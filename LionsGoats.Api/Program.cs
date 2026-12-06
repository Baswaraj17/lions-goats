using System.Security.Claims;
using System.Text;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.HttpOverrides;
using System.Text.Json;
using System.Text.Json.Serialization;
using LionsGoats.Api;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

var builder = WebApplication.CreateBuilder(args);

// ---- database: SQLite for local dev, PostgreSQL when the connection string has "Host=" ----
var cs = builder.Configuration.GetConnectionString("Default") ?? "Data Source=lionsgoats.db";
// The database is chosen by the connection string: PostgreSQL ("Host=..."), SQL Server / Azure SQL
// ("Server=..." or "Initial Catalog=..."), otherwise a local SQLite file for quick development.
// Retry-on-failure covers the short hiccups common on cloud databases (for example one that is waking up).
builder.Services.AddDbContext<AppDb>(o =>
{
    if (cs.Contains("Host=", StringComparison.OrdinalIgnoreCase)) o.UseNpgsql(cs, npg => npg.EnableRetryOnFailure());
    else if (cs.Contains("Server=", StringComparison.OrdinalIgnoreCase) || cs.Contains("Initial Catalog=", StringComparison.OrdinalIgnoreCase))
        o.UseSqlServer(cs, sql => sql.EnableRetryOnFailure());
    else o.UseSqlite(cs);
});

// ---- public-internet protection ----
builder.WebHost.ConfigureKestrel(k => k.Limits.MaxRequestBodySize = 256 * 1024); // a full game is far smaller
builder.Services.Configure<ForwardedHeadersOptions>(o =>
{
    // behind a host's reverse proxy, the real visitor address is in X-Forwarded-For
    o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    o.KnownNetworks.Clear();
    o.KnownProxies.Clear();
});
builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    o.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(ctx =>
    {
        var ip = ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown";
        var path = ctx.Request.Path;
        if (path.StartsWithSegments("/api/auth")) // sign-up, login, guest: slow down bots and password guessing
            return RateLimitPartition.GetFixedWindowLimiter("auth:" + ip, _ => new FixedWindowRateLimiterOptions { PermitLimit = 20, Window = TimeSpan.FromMinutes(1) });
        if (path.StartsWithSegments("/api/records") || path.StartsWithSegments("/api/games"))
            return RateLimitPartition.GetFixedWindowLimiter("write:" + ip, _ => new FixedWindowRateLimiterOptions { PermitLimit = 60, Window = TimeSpan.FromMinutes(1) });
        return RateLimitPartition.GetFixedWindowLimiter("all:" + ip, _ => new FixedWindowRateLimiterOptions { PermitLimit = 300, Window = TimeSpan.FromMinutes(1) });
    });
});

// ---- auth (JWT) ----
var jwtKey = builder.Configuration["Jwt:Key"] ?? throw new InvalidOperationException("Jwt:Key is missing");
var signingKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey));
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o =>
{
    o.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = false,
        ValidateAudience = false,
        ValidateLifetime = true,
        ValidateIssuerSigningKey = true,
        IssuerSigningKey = signingKey,
    };
    // SignalR (WebSockets) cannot send an Authorization header, so it sends the token in the query string
    o.Events = new JwtBearerEvents
    {
        OnMessageReceived = ctx =>
        {
            string? token = ctx.Request.Query["access_token"];
            if (!string.IsNullOrEmpty(token) && ctx.HttpContext.Request.Path.StartsWithSegments("/hubs"))
                ctx.Token = token;
            return Task.CompletedTask;
        },
    };
});
builder.Services.AddAuthorization();
builder.Services.AddSignalR();
builder.Services.AddSingleton<IGameResultStore, EfGameResultStore>();
builder.Services.AddSingleton<GameManager>();

// ---- CORS: the Angular site ----
var origins = builder.Configuration.GetSection("Cors:Origins").Get<string[]>() ?? new[] { "http://localhost:4200" };
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p.WithOrigins(origins).AllowAnyHeader().AllowAnyMethod().AllowCredentials()));

var app = builder.Build();

if (app.Environment.IsProduction() && (jwtKey.Length < 32 || jwtKey.StartsWith("dev-only", StringComparison.Ordinal)))
    throw new InvalidOperationException("Set a strong Jwt:Key (32+ random characters) before running in production.");

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDb>();
    // PostgreSQL and SQL Server use migrations (versioned schema changes) once they exist.
    // SQLite is only the quick local fallback.
    if (!db.Database.IsSqlite() && db.Database.GetMigrations().Any()) db.Database.Migrate();
    else db.Database.EnsureCreated();

    // housekeeping for a public site: old log entries, and guests who never played
    try
    {
        await db.LoginEvents.Where(e => e.At < DateTime.UtcNow.AddDays(-180)).ExecuteDeleteAsync();
        await db.Users.Where(u => u.IsGuest && u.CreatedAt < DateTime.UtcNow.AddDays(-30) && !u.Games.Any()).ExecuteDeleteAsync();
    }
    catch (Exception e)
    {
        app.Logger.LogWarning(e, "Housekeeping skipped");
    }
}

app.UseForwardedHeaders();
app.UseCors();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
app.MapHub<GameHub>("/hubs/game");

string MakeToken(User u) => new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
{
    Subject = new ClaimsIdentity(new[]
    {
        new Claim(ClaimTypes.NameIdentifier, u.Id.ToString()),
        new Claim(ClaimTypes.Name, u.UserName),
    }),
    Expires = DateTime.UtcNow.AddDays(14),
    SigningCredentials = new SigningCredentials(signingKey, SecurityAlgorithms.HmacSha256),
});

var adminName = builder.Configuration["Admin:UserName"] ?? "";
// Set Guests:Enabled=false (environment variable Guests__Enabled) to stop the server creating guest accounts.
var guestsEnabled = builder.Configuration.GetValue("Guests:Enabled", true);
bool IsAdmin(string? name) => adminName.Length > 0 && string.Equals(name, adminName, StringComparison.OrdinalIgnoreCase);

static async Task LogEventAsync(AppDb db, User user, string kind, HttpContext http)
{
    if (kind != "login-failed") user.LastLoginAt = DateTime.UtcNow;
    var agent = http.Request.Headers.UserAgent.ToString();
    db.LoginEvents.Add(new LoginEvent
    {
        UserId = user.Id,
        Kind = kind,
        IpAddress = http.Connection.RemoteIpAddress?.ToString(),
        UserAgent = agent.Length > 200 ? agent[..200] : agent,
    });
    await db.SaveChangesAsync();
}

static int? UserId(ClaimsPrincipal p) =>
    int.TryParse(p.FindFirst(ClaimTypes.NameIdentifier)?.Value, out var id) ? id : null;

// ---------------------------------------------------------------- endpoints
app.MapGet("/api/health", () => Results.Ok(new { status = "ok" }));

app.MapPost("/api/auth/register", async (Credentials c, AppDb db, HttpContext http) =>
{
    var name = (c.UserName ?? "").Trim();
    if (name.Length is < 3 or > 20 || !name.All(ch => char.IsAsciiLetterOrDigit(ch) || ch == '_'))
        return Results.BadRequest(new { error = "Username must be 3-20 letters, digits or underscores." });
    if ((c.Password ?? "").Length < 6)
        return Results.BadRequest(new { error = "Password must be at least 6 characters." });

    var normalized = name.ToUpperInvariant();
    if (await db.Users.AnyAsync(u => u.NormalizedName == normalized))
        return Results.Conflict(new { error = "That username is taken." });

    var user = new User
    {
        UserName = name,
        NormalizedName = normalized,
        PasswordHash = BCrypt.Net.BCrypt.HashPassword(c.Password),
    };
    db.Users.Add(user);
    await db.SaveChangesAsync();
    await LogEventAsync(db, user, "register", http);
    return Results.Ok(new AuthResponse(MakeToken(user), user.UserName, false, IsAdmin(user.UserName)));
});

app.MapPost("/api/auth/login", async (Credentials c, AppDb db, HttpContext http) =>
{
    var normalized = (c.UserName ?? "").Trim().ToUpperInvariant();
    var user = await db.Users.FirstOrDefaultAsync(u => u.NormalizedName == normalized);
    if (user?.PasswordHash is null || !BCrypt.Net.BCrypt.Verify(c.Password ?? "", user.PasswordHash))
    {
        if (user is not null) await LogEventAsync(db, user, "login-failed", http);
        return Results.Json(new { error = "Wrong username or password." }, statusCode: 401);
    }
    await LogEventAsync(db, user, "login", http);
    return Results.Ok(new AuthResponse(MakeToken(user), user.UserName, false, IsAdmin(user.UserName)));
});

app.MapPost("/api/auth/guest", async (AppDb db, HttpContext http) =>
{
    if (!guestsEnabled) return Results.Json(new { error = "Guest play is turned off. Please register." }, statusCode: 403);
    for (var attempt = 0; attempt < 10; attempt++)
    {
        var name = $"Guest{Random.Shared.Next(1000, 10000)}";
        var normalized = name.ToUpperInvariant();
        if (await db.Users.AnyAsync(u => u.NormalizedName == normalized)) continue;
        var user = new User { UserName = name, NormalizedName = normalized, IsGuest = true };
        db.Users.Add(user);
        await db.SaveChangesAsync();
        await LogEventAsync(db, user, "guest", http);
        return Results.Ok(new AuthResponse(MakeToken(user), user.UserName, true, false));
    }
    return Results.Json(new { error = "Could not create a guest, try again." }, statusCode: 503);
});

app.MapPost("/api/games", async (GameSubmission g, ClaimsPrincipal me, AppDb db) =>
{
    var userId = UserId(me);
    if (userId is null) return Results.Unauthorized();
    if (g.Side is not ("lion" or "goat") ||
        g.Difficulty is not ("easy" or "medium" or "hard") ||
        g.Winner is not ("lion" or "goat" or "draw") ||
        g.Captured is < 0 or > 24 || g.Plies is < 0 or > 1000)
        return Results.BadRequest(new { error = "Invalid game result." });

    db.Games.Add(new GameResult
    {
        UserId = userId.Value,
        Side = g.Side,
        Difficulty = g.Difficulty,
        Winner = g.Winner,
        Captured = g.Captured,
        Plies = g.Plies,
        Mode = "computer",
        Reason = "normal",
    });
    await db.SaveChangesAsync();
    return Results.Ok(new { saved = true });
}).RequireAuthorization();

// A finished (or abandoned) game against the computer, or two players on one screen.
// The browser sends only the moves; the server replays them with the real rules, so the result is verified.
app.MapPost("/api/records", async (RecordSubmission r, ClaimsPrincipal me, IGameResultStore store) =>
{
    var userId = UserId(me);
    if (userId is null) return Results.Unauthorized();
    if (r.Mode is not ("computer" or "local")) return Results.BadRequest(new { error = "Invalid mode." });
    if (r.Mode == "computer" && (r.Difficulty is not ("easy" or "medium" or "hard") || r.HumanSide is not ("lion" or "goat")))
        return Results.BadRequest(new { error = "Invalid computer game." });
    var config = Replay.ValidConfig(r.Config);
    if (config is null) return Results.BadRequest(new { error = "Invalid rules." });
    var moves = r.Moves ?? new List<ClientMove>();
    if (moves.Count is < 1 or > 1500) return Results.BadRequest(new { error = "Invalid number of moves." });

    var replay = Replay.Run(config, moves);
    if (replay.State is null) return Results.BadRequest(new { error = replay.Error });
    var s = replay.State;
    var finished = s.Winner != null;
    var vsComputer = r.Mode == "computer";
    var human = r.HumanSide;
    var version = r.EngineVersion is { Length: > 20 } v ? v[..20] : r.EngineVersion;

    var recordId = await store.SaveRecordAsync(new GameRecordData(
        r.Mode, vsComputer ? r.Difficulty : null,
        vsComputer && human == "lion" ? userId : null, vsComputer && human == "goat" ? userId : null, userId,
        vsComputer && human == "goat" ? "ai" : "human", vsComputer && human == "lion" ? "ai" : "human",
        s.Winner, finished ? "normal" : "abandoned", s.GoatsCaptured, s.Plies,
        Math.Clamp(r.DurationSeconds, 0, 86400), Math.Clamp(r.Undos, 0, 1000),
        config, vsComputer ? version : null, DateTime.UtcNow, replay.Moves));

    // only finished games against the computer count for the leaderboard
    if (vsComputer && finished)
        await store.SaveAsync(new[] { new FinishedGame(userId.Value, human!, s.Winner!, s.GoatsCaptured, s.Plies, "normal", null, "computer", r.Difficulty!, recordId) });

    return Results.Ok(new { saved = true, recordId, moves = replay.Moves.Count, winner = s.Winner });
}).RequireAuthorization();

app.MapGet("/api/me/history", async (ClaimsPrincipal me, AppDb db) =>
{
    var userId = UserId(me);
    if (userId is null) return Results.Unauthorized();
    var recent = await db.Games.Where(g => g.UserId == userId)
        .OrderByDescending(g => g.PlayedAt).Take(20)
        .Select(g => new { g.Side, g.Difficulty, g.Winner, g.Captured, g.Plies, g.PlayedAt })
        .ToListAsync();
    var total = await db.Games.CountAsync(g => g.UserId == userId);
    var wins = await db.Games.CountAsync(g => g.UserId == userId && g.Winner == g.Side);
    return Results.Ok(new { total, wins, recent });
}).RequireAuthorization();

// Score: a win is worth 1 (easy), 2 (medium) or 3 (hard or online). Guests are not ranked.
app.MapGet("/api/leaderboard", async (AppDb db) =>
{
    var rows = await db.Games.Where(g => !g.User.IsGuest)
        .GroupBy(g => g.User.UserName)
        .Select(x => new
        {
            Player = x.Key,
            Games = x.Count(),
            Wins = x.Count(g => g.Winner == g.Side),
            Score = x.Sum(g => g.Winner == g.Side ? (g.Difficulty == "hard" || g.Difficulty == "online" ? 3 : g.Difficulty == "medium" ? 2 : 1) : 0),
        })
        .OrderByDescending(r => r.Score).ThenByDescending(r => r.Wins)
        .Take(20)
        .ToListAsync();
    return Results.Ok(rows);
});

app.MapGet("/api/stats", async (AppDb db, GameManager games) =>
{
    var today = DateTime.UtcNow.Date;
    return Results.Ok(new
    {
        totalGames = await db.Games.CountAsync(),
        gamesToday = await db.Games.CountAsync(g => g.PlayedAt >= today),
        players = await db.Users.CountAsync(u => !u.IsGuest),
        guests = await db.Users.CountAsync(u => u.IsGuest),
        online = games.OnlineCount,
    });
});

// Latest finished games from everyone (public): shows the site is alive.
app.MapGet("/api/recent", async (AppDb db) =>
    Results.Ok(await db.Games.OrderByDescending(g => g.PlayedAt).Take(10)
        .Select(g => new { Player = g.User.UserName, g.Side, g.Mode, g.Difficulty, Won = g.Winner == g.Side, Draw = g.Winner == "draw", g.PlayedAt })
        .ToListAsync()));

// ---- admin: read-only views of every table (only the account named in Admin:UserName) ----
IResult? NotAdmin(ClaimsPrincipal me) =>
    IsAdmin(me.FindFirst(ClaimTypes.Name)?.Value) ? null : Results.Json(new { error = "Admin only." }, statusCode: 403);

app.MapGet("/api/admin/summary", async (ClaimsPrincipal me, AppDb db) =>
    NotAdmin(me) ?? Results.Ok(new
    {
        users = await db.Users.CountAsync(u => !u.IsGuest),
        guests = await db.Users.CountAsync(u => u.IsGuest),
        games = await db.Games.CountAsync(),
        onlineGames = await db.Games.CountAsync(g => g.Mode == "online"),
        loginEvents = await db.LoginEvents.CountAsync(),
        records = await db.GameRecords.CountAsync(),
        moves = await db.GameMoves.LongCountAsync(),
    })).RequireAuthorization();

app.MapGet("/api/admin/users", async (ClaimsPrincipal me, AppDb db) =>
    NotAdmin(me) ?? Results.Ok(await db.Users.OrderByDescending(u => u.Id)
        .Select(u => new { u.Id, u.UserName, u.IsGuest, u.CreatedAt, u.LastLoginAt, Games = u.Games.Count(), Wins = u.Games.Count(g => g.Winner == g.Side) })
        .ToListAsync())).RequireAuthorization();

app.MapGet("/api/admin/games", async (ClaimsPrincipal me, AppDb db) =>
    NotAdmin(me) ?? Results.Ok(await db.Games.OrderByDescending(g => g.PlayedAt).Take(200)
        .Select(g => new
        {
            g.Id, g.PlayedAt, Player = g.User.UserName, g.Side, g.Mode, g.Difficulty, g.Winner, g.Reason, g.Captured, g.Plies,
            Opponent = db.Users.Where(u => u.Id == g.OpponentUserId).Select(u => u.UserName).FirstOrDefault(),
        })
        .ToListAsync())).RequireAuthorization();

app.MapGet("/api/admin/logins", async (ClaimsPrincipal me, AppDb db) =>
    NotAdmin(me) ?? Results.Ok(await db.LoginEvents.OrderByDescending(e => e.At).Take(200)
        .Select(e => new { e.Id, e.At, Player = e.User.UserName, e.Kind, e.IpAddress, e.UserAgent })
        .ToListAsync())).RequireAuthorization();

app.MapGet("/api/admin/records", async (ClaimsPrincipal me, AppDb db) =>
    NotAdmin(me) ?? Results.Ok(await db.GameRecords.OrderByDescending(g => g.Id).Take(200)
        .Select(g => new { g.Id, g.PlayedAt, g.Mode, g.Difficulty, g.LionType, g.GoatType, g.Winner, g.Reason, g.MoveCount, g.Plies, g.DurationSeconds, g.Undos, g.EngineVersion })
        .ToListAsync())).RequireAuthorization();

// Training data: one game per line (JSON Lines), with every move. Optional filters: ?mode=online&since=2026-01-01
var exportJson = new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase, DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull };
app.MapGet("/api/admin/export", async (HttpContext http, ClaimsPrincipal me, AppDb db, string? mode, DateTime? since) =>
{
    if (NotAdmin(me) is { } denied) return denied;
    http.Response.ContentType = "application/x-ndjson";
    http.Response.Headers.ContentDisposition = "attachment; filename=lions-goats-games.jsonl";
    long lastId = 0;
    while (true) // in batches, so years of games never have to fit in memory
    {
        var query = db.GameRecords.AsNoTracking().Where(g => g.Id > lastId);
        if (!string.IsNullOrEmpty(mode)) query = query.Where(g => g.Mode == mode);
        if (since is not null) query = query.Where(g => g.PlayedAt >= since);
        var batch = await query.OrderBy(g => g.Id).Take(200).Include(g => g.Moves).ToListAsync();
        if (batch.Count == 0) break;
        foreach (var g in batch)
        {
            var line = new
            {
                g.Id, g.PlayedAt, g.Mode, g.Difficulty, lion = g.LionType, goat = g.GoatType,
                g.Winner, g.Reason, g.Captured, g.Plies, g.DurationSeconds, g.Undos, g.EngineVersion,
                rules = new { totalGoats = g.TotalGoats, capturesToWin = g.CapturesToWin, maxPlies = g.MaxPlies, mandatoryCapture = g.MandatoryCapture },
                moves = g.Moves.OrderBy(m => m.Ply).Select(m => new { m.Ply, m.Side, m.Type, from = m.FromNode, over = m.OverNode, to = m.ToNode, ms = m.ThinkMs }),
            };
            await http.Response.WriteAsync(JsonSerializer.Serialize(line, exportJson) + "\n");
        }
        lastId = batch[^1].Id;
    }
    return Results.Empty;
}).RequireAuthorization();

app.Run();
