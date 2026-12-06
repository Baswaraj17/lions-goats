using System.Collections.Concurrent;
using Microsoft.AspNetCore.SignalR;

namespace LionsGoats.Api;

public record FinishedGame(
    int UserId, string Side, string Winner, int Captured, int Plies, string Reason,
    int? OpponentUserId, string Mode, string Difficulty, long? RecordId);

public interface IGameResultStore
{
    /// <summary>Stores the full game (every move) and returns its id.</summary>
    Task<long> SaveRecordAsync(GameRecordData data);

    /// <summary>Stores the per-player results that feed the leaderboard.</summary>
    Task SaveAsync(IReadOnlyList<FinishedGame> results);
}

public class Player
{
    public int UserId { get; init; }
    public string Name { get; init; } = "";
    public string Side { get; init; } = "";
    public string? Connection { get; set; }
}

public class OnlineGame
{
    public string Id { get; init; } = "";
    public GameState State { get; init; } = new();
    public Player Lion { get; init; } = new();
    public Player Goat { get; init; } = new();
    public bool Finished { get; set; }
    public List<RecordedMove> Moves { get; } = new();
    public DateTime StartedAt { get; } = DateTime.UtcNow;
    public DateTime LastMoveAt { get; set; } = DateTime.UtcNow;
    public object Gate { get; } = new();
    public string Group => $"game-{Id}";

    public Player? PlayerFor(int userId) => Lion.UserId == userId ? Lion : Goat.UserId == userId ? Goat : null;
}

/// <summary>
/// Holds every live online game in memory. The server is the referee: it validates each move with
/// the same rules as the browser, so players cannot cheat or fake results.
/// </summary>
public class GameManager(IHubContext<GameHub> hub, IGameResultStore store, IConfiguration config, ILogger<GameManager> log)
{
    readonly ConcurrentDictionary<string, OnlineGame> games = new();
    readonly ConcurrentDictionary<int, string> userGame = new();
    readonly ConcurrentDictionary<int, int> connections = new();
    readonly object queueLock = new();
    (int UserId, string Name, string Conn)? waiting;

    public int OnlineCount => connections.Count;

    GameConfigDto NewConfig() => new()
    {
        TotalGoats = config.GetValue("Game:TotalGoats", 24),
        CapturesToWin = config.GetValue("Game:CapturesToWin", 14),
        MaxPlies = config.GetValue("Game:MaxPlies", 400),
    };

    static object MatchMessage(OnlineGame g, Player p)
    {
        GameState snapshot;
        lock (g.Gate) snapshot = g.State.Clone();
        return new { gameId = g.Id, side = p.Side, opponent = (p.Side == "lion" ? g.Goat : g.Lion).Name, state = snapshot };
    }

    Task BroadcastCountAsync() => hub.Clients.All.SendAsync("OnlineCount", connections.Count);

    /// <summary>If the user already has an unfinished game, reattach this connection to it.</summary>
    async Task<bool> ResumeAsync(int userId, string conn)
    {
        if (!userGame.TryGetValue(userId, out var gid) || !games.TryGetValue(gid, out var g) || g.Finished) return false;
        var p = g.PlayerFor(userId)!;
        lock (g.Gate) p.Connection = conn;
        await hub.Groups.AddToGroupAsync(conn, g.Group);
        await hub.Clients.Client(conn).SendAsync("MatchFound", MatchMessage(g, p));
        return true;
    }

    public async Task ConnectedAsync(int userId, string conn)
    {
        connections.AddOrUpdate(userId, 1, (_, n) => n + 1);
        await BroadcastCountAsync();
        await ResumeAsync(userId, conn); // page refresh or dropped connection mid-game
    }

    public async Task DisconnectedAsync(int userId, string conn)
    {
        lock (queueLock)
        {
            if (waiting is { } w && w.Conn == conn) waiting = null;
        }
        if (connections.AddOrUpdate(userId, 0, (_, n) => Math.Max(0, n - 1)) == 0)
            connections.TryRemove(new KeyValuePair<int, int>(userId, 0));
        await BroadcastCountAsync();

        if (userGame.TryGetValue(userId, out var gid) && games.TryGetValue(gid, out var g) && !g.Finished)
        {
            var p = g.PlayerFor(userId)!;
            if (p.Connection == conn) _ = ForfeitLaterAsync(g, p, conn);
        }
    }

    async Task ForfeitLaterAsync(OnlineGame g, Player p, string conn)
    {
        await Task.Delay(TimeSpan.FromSeconds(30)); // grace period to reconnect or refresh
        bool forfeit;
        lock (g.Gate) forfeit = !g.Finished && p.Connection == conn;
        if (forfeit) await FinishAsync(g, p.Side == "lion" ? "goat" : "lion", "disconnected");
    }

    public async Task FindMatchAsync(int userId, string name, string conn)
    {
        if (await ResumeAsync(userId, conn)) return;

        OnlineGame? game = null;
        lock (queueLock)
        {
            if (waiting is { } w && w.UserId != userId)
            {
                waiting = null;
                var firstIsLion = Random.Shared.Next(2) == 0;
                game = new OnlineGame
                {
                    Id = Guid.NewGuid().ToString("N")[..8],
                    State = Rules.NewGame(NewConfig()),
                    Lion = new Player { UserId = firstIsLion ? w.UserId : userId, Name = firstIsLion ? w.Name : name, Side = "lion", Connection = firstIsLion ? w.Conn : conn },
                    Goat = new Player { UserId = firstIsLion ? userId : w.UserId, Name = firstIsLion ? name : w.Name, Side = "goat", Connection = firstIsLion ? conn : w.Conn },
                };
                games[game.Id] = game;
                userGame[game.Lion.UserId] = game.Id;
                userGame[game.Goat.UserId] = game.Id;
            }
            else waiting = (userId, name, conn);
        }

        if (game is null)
        {
            await hub.Clients.Client(conn).SendAsync("Waiting");
            return;
        }
        foreach (var p in new[] { game.Lion, game.Goat })
        {
            await hub.Groups.AddToGroupAsync(p.Connection!, game.Group);
            await hub.Clients.Client(p.Connection!).SendAsync("MatchFound", MatchMessage(game, p));
        }
    }

    public void CancelSearch(int userId)
    {
        lock (queueLock)
        {
            if (waiting is { } w && w.UserId == userId) waiting = null;
        }
    }

    /// <summary>Returns an error message for the caller, or null when the move was accepted.</summary>
    public async Task<string?> MoveAsync(string gameId, int userId, MoveAction action)
    {
        if (!games.TryGetValue(gameId, out var g)) return "Game not found.";
        GameState snapshot;
        string? winner;
        lock (g.Gate)
        {
            if (g.Finished) return "The game is over.";
            var p = g.PlayerFor(userId);
            if (p is null) return "You are not in this game.";
            if (p.Side != g.State.Turn) return "It is not your turn.";
            var sideBefore = g.State.Turn;
            if (!Rules.TryApply(g.State, action)) return "Illegal move.";
            var now = DateTime.UtcNow; // keep every move, with how long the player thought
            g.Moves.Add(new RecordedMove(g.Moves.Count + 1, sideBefore, action.Type, action.From, action.Over, action.To,
                (int)Math.Min((now - g.LastMoveAt).TotalMilliseconds, 3_600_000)));
            g.LastMoveAt = now;
            snapshot = g.State.Clone();
            winner = g.State.Winner;
        }
        await hub.Clients.Group(g.Group).SendAsync("StateUpdated", new { gameId = g.Id, state = snapshot });
        if (winner != null) await FinishAsync(g, winner, "normal");
        return null;
    }

    public async Task ResignAsync(string gameId, int userId)
    {
        if (!games.TryGetValue(gameId, out var g)) return;
        var p = g.PlayerFor(userId);
        if (p is null || g.Finished) return;
        await FinishAsync(g, p.Side == "lion" ? "goat" : "lion", "resigned");
    }

    async Task FinishAsync(OnlineGame g, string winner, string reason)
    {
        GameState snapshot;
        List<RecordedMove> moves;
        bool already;
        lock (g.Gate)
        {
            already = g.Finished;
            g.Finished = true;
            if (g.State.Winner == null) g.State.Winner = winner; // resign / disconnect
            snapshot = g.State.Clone();
            moves = g.Moves.ToList();
        }
        if (already) return;

        if (reason != "normal")
            await hub.Clients.Group(g.Group).SendAsync("StateUpdated", new { gameId = g.Id, state = snapshot });

        try
        {
            var recordId = await store.SaveRecordAsync(new GameRecordData(
                "online", null, g.Lion.UserId, g.Goat.UserId, null, "human", "human", winner, reason,
                snapshot.GoatsCaptured, snapshot.Plies, (int)(DateTime.UtcNow - g.StartedAt).TotalSeconds, 0,
                snapshot.Config, null, DateTime.UtcNow, moves));
            await store.SaveAsync(new[]
            {
                new FinishedGame(g.Lion.UserId, "lion", winner, snapshot.GoatsCaptured, snapshot.Plies, reason, g.Goat.UserId, "online", "online", recordId),
                new FinishedGame(g.Goat.UserId, "goat", winner, snapshot.GoatsCaptured, snapshot.Plies, reason, g.Lion.UserId, "online", "online", recordId),
            });
        }
        catch (Exception e)
        {
            log.LogError(e, "Could not save online game {GameId}", g.Id);
        }

        await hub.Clients.Group(g.Group).SendAsync("GameOver", new { gameId = g.Id, winner, reason });

        userGame.TryRemove(new KeyValuePair<int, string>(g.Lion.UserId, g.Id));
        userGame.TryRemove(new KeyValuePair<int, string>(g.Goat.UserId, g.Id));
        _ = Task.Delay(TimeSpan.FromMinutes(5)).ContinueWith(_ => games.TryRemove(g.Id, out OnlineGame? _));
    }
}
