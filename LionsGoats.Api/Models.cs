using Microsoft.EntityFrameworkCore;

namespace LionsGoats.Api;

public class User
{
    public int Id { get; set; }
    public string UserName { get; set; } = "";
    public string NormalizedName { get; set; } = "";
    /// <summary>Null for guests.</summary>
    public string? PasswordHash { get; set; }
    public bool IsGuest { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? LastLoginAt { get; set; }
    public List<LoginEvent> Logins { get; set; } = new();
    public List<GameResult> Games { get; set; } = new();
}

public class GameResult
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public User User { get; set; } = null!;
    /// <summary>"lion" or "goat": the side the human played.</summary>
    public string Side { get; set; } = "";
    public string Difficulty { get; set; } = "";
    /// <summary>"lion", "goat" or "draw".</summary>
    public string Winner { get; set; } = "";
    public int Captured { get; set; }
    public int Plies { get; set; }
    /// <summary>"computer" (played against the AI) or "online" (against another person).</summary>
    public string Mode { get; set; } = "computer";
    /// <summary>"normal", "resigned" or "disconnected".</summary>
    public string Reason { get; set; } = "normal";
    /// <summary>The other player, for online games.</summary>
    public int? OpponentUserId { get; set; }
    /// <summary>The full game (every move) this result came from.</summary>
    public long? GameRecordId { get; set; }
    public DateTime PlayedAt { get; set; } = DateTime.UtcNow;
}

/// <summary>
/// One row per game, whoever played it (computer, two players on one screen, or online).
/// This is the training data: the rules used, who played, the result and, in GameMoves, every move.
/// </summary>
public class GameRecord
{
    public long Id { get; set; }
    public DateTime PlayedAt { get; set; } = DateTime.UtcNow;
    /// <summary>"computer", "local" (two players, one screen) or "online".</summary>
    public string Mode { get; set; } = "";
    public string? Difficulty { get; set; }
    public int? LionUserId { get; set; }
    public int? GoatUserId { get; set; }
    /// <summary>The account that uploaded the game (computer and local games).</summary>
    public int? SubmittedByUserId { get; set; }
    /// <summary>"human" or "ai".</summary>
    public string LionType { get; set; } = "human";
    public string GoatType { get; set; } = "human";
    /// <summary>"lion", "goat", "draw", or null when the game was abandoned.</summary>
    public string? Winner { get; set; }
    /// <summary>"normal", "resigned", "disconnected" or "abandoned".</summary>
    public string Reason { get; set; } = "normal";
    public int Captured { get; set; }
    public int Plies { get; set; }
    public int MoveCount { get; set; }
    public int DurationSeconds { get; set; }
    public int Undos { get; set; }
    public int TotalGoats { get; set; }
    public int CapturesToWin { get; set; }
    public int MaxPlies { get; set; }
    public bool MandatoryCapture { get; set; }
    /// <summary>Version of the computer opponent that played (computer games).</summary>
    public string? EngineVersion { get; set; }
    public List<GameMove> Moves { get; set; } = new();
}

/// <summary>One row per move. Positions are not stored: replaying the moves with the engine rebuilds them.</summary>
public class GameMove
{
    public long GameRecordId { get; set; }
    public GameRecord Record { get; set; } = null!;
    public int Ply { get; set; }
    public string Side { get; set; } = "";
    /// <summary>lionStep, lionJump, goatPlace, goatMove</summary>
    public string Type { get; set; } = "";
    public int? FromNode { get; set; }
    public int? OverNode { get; set; }
    public int? ToNode { get; set; }
    /// <summary>Milliseconds the player (or the computer) took to choose this move.</summary>
    public int ThinkMs { get; set; }
}

/// <summary>One row per register / login / guest / failed login: the account activity log.</summary>
public class LoginEvent
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public User User { get; set; } = null!;
    /// <summary>"register", "login", "guest" or "login-failed".</summary>
    public string Kind { get; set; } = "";
    public string? IpAddress { get; set; }
    public string? UserAgent { get; set; }
    public DateTime At { get; set; } = DateTime.UtcNow;
}

public class AppDb(DbContextOptions<AppDb> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<GameResult> Games => Set<GameResult>();
    public DbSet<LoginEvent> LoginEvents => Set<LoginEvent>();
    public DbSet<GameRecord> GameRecords => Set<GameRecord>();
    public DbSet<GameMove> GameMoves => Set<GameMove>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        // sensible column sizes (also required to index text columns on SQL Server)
        b.Entity<User>().Property(u => u.UserName).HasMaxLength(20);
        b.Entity<User>().Property(u => u.NormalizedName).HasMaxLength(20);
        b.Entity<User>().Property(u => u.PasswordHash).HasMaxLength(100);
        b.Entity<GameResult>().Property(g => g.Side).HasMaxLength(10);
        b.Entity<GameResult>().Property(g => g.Difficulty).HasMaxLength(10);
        b.Entity<GameResult>().Property(g => g.Winner).HasMaxLength(10);
        b.Entity<GameResult>().Property(g => g.Mode).HasMaxLength(20);
        b.Entity<GameResult>().Property(g => g.Reason).HasMaxLength(20);
        b.Entity<GameRecord>().Property(g => g.Mode).HasMaxLength(20);
        b.Entity<GameRecord>().Property(g => g.Difficulty).HasMaxLength(10);
        b.Entity<GameRecord>().Property(g => g.LionType).HasMaxLength(10);
        b.Entity<GameRecord>().Property(g => g.GoatType).HasMaxLength(10);
        b.Entity<GameRecord>().Property(g => g.Winner).HasMaxLength(10);
        b.Entity<GameRecord>().Property(g => g.Reason).HasMaxLength(20);
        b.Entity<GameRecord>().Property(g => g.EngineVersion).HasMaxLength(20);
        b.Entity<GameMove>().Property(m => m.Side).HasMaxLength(10);
        b.Entity<GameMove>().Property(m => m.Type).HasMaxLength(20);
        b.Entity<LoginEvent>().Property(e => e.Kind).HasMaxLength(20);
        b.Entity<LoginEvent>().Property(e => e.IpAddress).HasMaxLength(64);
        b.Entity<LoginEvent>().Property(e => e.UserAgent).HasMaxLength(256);
        b.Entity<User>().HasIndex(u => u.NormalizedName).IsUnique();
        b.Entity<GameResult>().HasIndex(g => g.PlayedAt);
        b.Entity<LoginEvent>().HasIndex(e => e.At);
        b.Entity<GameRecord>().HasIndex(g => g.PlayedAt);
        b.Entity<GameRecord>().HasIndex(g => g.Mode);
        b.Entity<GameMove>().HasKey(m => new { m.GameRecordId, m.Ply });
        b.Entity<GameMove>().HasOne(m => m.Record).WithMany(r => r.Moves).HasForeignKey(m => m.GameRecordId);
        b.Entity<GameResult>().HasIndex(g => g.GameRecordId);
    }
}

public record Credentials(string? UserName, string? Password);
public record AuthResponse(string Token, string UserName, bool IsGuest, bool IsAdmin);
public record GameSubmission(string Side, string Difficulty, string Winner, int Captured, int Plies);
