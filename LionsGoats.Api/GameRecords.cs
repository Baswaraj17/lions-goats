namespace LionsGoats.Api;

// Full game records: every move of every game, kept for analysis and for training the computer opponent.

public record ClientMove(string Type, int? From, int? Over, int? To, int? ThinkMs);

public record RecordedMove(int Ply, string Side, string Type, int? From, int? Over, int? To, int ThinkMs);

/// <summary>What the browser sends when a game against the computer, or a two-player game on one screen, ends.</summary>
public record RecordSubmission(
    string Mode, string? Difficulty, string? HumanSide, GameConfigDto? Config,
    List<ClientMove>? Moves, int Undos, int DurationSeconds, string? EngineVersion);

public record GameRecordData(
    string Mode, string? Difficulty, int? LionUserId, int? GoatUserId, int? SubmittedByUserId,
    string LionType, string GoatType, string? Winner, string Reason,
    int Captured, int Plies, int DurationSeconds, int Undos,
    GameConfigDto Config, string? EngineVersion, DateTime PlayedAt,
    IReadOnlyList<RecordedMove> Moves);

public static class Replay
{
    public record Result(GameState? State, List<RecordedMove> Moves, string? Error);

    /// <summary>Rules the server is willing to record. Anything outside these ranges is rejected.</summary>
    public static GameConfigDto? ValidConfig(GameConfigDto? c)
    {
        if (c is null) return new GameConfigDto();
        if (c.TotalGoats is < 10 or > 30 || c.CapturesToWin < 1 || c.CapturesToWin > c.TotalGoats || c.MaxPlies is < 20 or > 2000)
            return null;
        return c;
    }

    /// <summary>
    /// Plays a move list from the start with the server's rules. The result is computed here,
    /// never taken from the browser, so a recorded game is always a legal game.
    /// </summary>
    public static Result Run(GameConfigDto config, IReadOnlyList<ClientMove> moves)
    {
        var state = Rules.NewGame(config);
        var recorded = new List<RecordedMove>();
        foreach (var m in moves)
        {
            if (state.Winner != null) return new Result(null, recorded, "Moves continue after the game ended.");
            var side = state.Turn;
            var action = new MoveAction { Type = m.Type, From = m.From, Over = m.Over, To = m.To };
            if (!Rules.TryApply(state, action)) return new Result(null, recorded, $"Illegal move number {recorded.Count + 1}.");
            recorded.Add(new RecordedMove(recorded.Count + 1, side, m.Type, m.From, m.Over, m.To, Math.Clamp(m.ThinkMs ?? 0, 0, 3_600_000)));
        }
        return new Result(state, recorded, null);
    }
}
