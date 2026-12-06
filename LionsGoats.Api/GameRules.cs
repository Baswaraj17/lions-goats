using System.Reflection;
using System.Text.Json;

namespace LionsGoats.Api;

// Server-side copy of the game rules. Same rules as the TypeScript engine in the Angular app;
// board.json is generated from that engine so the geometry cannot drift.

public class GameConfigDto
{
    public int TotalGoats { get; set; } = 24;
    public int CapturesToWin { get; set; } = 14;
    public bool MandatoryCapture { get; set; } = false;
    public int MaxPlies { get; set; } = 400;
}

/// <summary>Serialised as-is to the browser, so property names match the TypeScript GameState.</summary>
public class GameState
{
    public GameConfigDto Config { get; set; } = new();
    public int[] Lions { get; set; } = new int[2];
    public bool[] Goats { get; set; } = Array.Empty<bool>();
    public int GoatsInHand { get; set; }
    public int GoatsCaptured { get; set; }
    public string Turn { get; set; } = "lion";
    public string? Winner { get; set; }
    public int Plies { get; set; }

    public GameState Clone() => new()
    {
        Config = Config,
        Lions = (int[])Lions.Clone(),
        Goats = (bool[])Goats.Clone(),
        GoatsInHand = GoatsInHand,
        GoatsCaptured = GoatsCaptured,
        Turn = Turn,
        Winner = Winner,
        Plies = Plies,
    };
}

public class MoveAction
{
    public string Type { get; set; } = "";
    public int? From { get; set; }
    public int? To { get; set; }
    public int? Over { get; set; }
}

public record JumpDto(int Over, int To);

public class BoardData
{
    public int Center { get; set; }
    public int[][] Neighbors { get; set; } = Array.Empty<int[]>();
    public JumpDto[][] Jumps { get; set; } = Array.Empty<JumpDto[]>();

    public static BoardData Load()
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("board.json")
            ?? throw new InvalidOperationException("board.json is not embedded in the assembly.");
        return JsonSerializer.Deserialize<BoardData>(stream, new JsonSerializerOptions { PropertyNameCaseInsensitive = true })!;
    }
}

public static class Rules
{
    static readonly BoardData Board = BoardData.Load();

    public static GameState NewGame(GameConfigDto config)
    {
        var goats = new bool[Board.Neighbors.Length];
        var ring = Board.Neighbors[Board.Center];
        foreach (var id in ring) goats[id] = true;
        return new GameState
        {
            Config = config,
            Lions = new[] { Board.Center, Board.Center },
            Goats = goats,
            GoatsInHand = config.TotalGoats - ring.Length,
            Turn = "lion",
        };
    }

    static bool IsEmpty(GameState s, int id) => !s.Goats[id] && s.Lions[0] != id && s.Lions[1] != id;

    static List<MoveAction> LionActions(GameState s)
    {
        var positions = s.Lions.Distinct().ToList();
        var jumps = new List<MoveAction>();
        var steps = new List<MoveAction>();
        foreach (var p in positions)
        {
            foreach (var j in Board.Jumps[p])
                if (s.Goats[j.Over] && IsEmpty(s, j.To))
                    jumps.Add(new MoveAction { Type = "lionJump", From = p, Over = j.Over, To = j.To });
            foreach (var to in Board.Neighbors[p])
                if (IsEmpty(s, to))
                    steps.Add(new MoveAction { Type = "lionStep", From = p, To = to });
        }
        if (s.Config.MandatoryCapture && jumps.Count > 0) return jumps;
        jumps.AddRange(steps);
        return jumps;
    }

    static List<MoveAction> GoatActions(GameState s)
    {
        var acts = new List<MoveAction>();
        if (s.GoatsInHand > 0)
        {
            for (var id = 0; id < Board.Neighbors.Length; id++)
                if (IsEmpty(s, id)) acts.Add(new MoveAction { Type = "goatPlace", To = id });
        }
        else
        {
            for (var id = 0; id < Board.Neighbors.Length; id++)
            {
                if (!s.Goats[id]) continue;
                foreach (var to in Board.Neighbors[id])
                    if (IsEmpty(s, to)) acts.Add(new MoveAction { Type = "goatMove", From = id, To = to });
            }
        }
        if (acts.Count == 0) acts.Add(new MoveAction { Type = "goatPass" });
        return acts;
    }

    public static List<MoveAction> LegalActions(GameState s)
    {
        if (s.Winner != null) return new List<MoveAction>();
        return s.Turn == "lion" ? LionActions(s) : GoatActions(s);
    }

    static bool Same(MoveAction a, MoveAction b) =>
        a.Type == b.Type && a.From == b.From && a.To == b.To && a.Over == b.Over;

    static void MoveLion(GameState s, int from, int to) => s.Lions[s.Lions[0] == from ? 0 : 1] = to;

    static void CheckDraw(GameState s)
    {
        if (s.Winner == null && s.Plies >= s.Config.MaxPlies) s.Winner = "draw";
    }

    static void EndLionTurn(GameState s)
    {
        s.Turn = "goat";
        s.Plies++;
        CheckDraw(s);
    }

    static void EndGoatTurn(GameState s)
    {
        s.Turn = "lion";
        s.Plies++;
        if (LionActions(s).Count == 0) s.Winner = "goat"; // lions with no move lose
        else CheckDraw(s);
    }

    static void ApplyUnchecked(GameState s, MoveAction a)
    {
        switch (a.Type)
        {
            case "lionStep":
                MoveLion(s, a.From!.Value, a.To!.Value);
                EndLionTurn(s);
                break;
            case "lionJump":
                MoveLion(s, a.From!.Value, a.To!.Value);
                s.Goats[a.Over!.Value] = false;
                s.GoatsCaptured++;
                if (s.GoatsCaptured >= s.Config.CapturesToWin) s.Winner = "lion";
                else EndLionTurn(s); // one jump per turn
                break;
            case "goatPlace":
                s.Goats[a.To!.Value] = true;
                s.GoatsInHand--;
                EndGoatTurn(s);
                break;
            case "goatMove":
                s.Goats[a.From!.Value] = false;
                s.Goats[a.To!.Value] = true;
                EndGoatTurn(s);
                break;
            case "goatPass":
                EndGoatTurn(s);
                break;
        }
    }

    /// <summary>Validate and apply one action in place. Goats with no move pass automatically.</summary>
    public static bool TryApply(GameState s, MoveAction a)
    {
        if (!LegalActions(s).Any(x => Same(x, a))) return false;
        ApplyUnchecked(s, a);
        while (s.Winner == null && s.Turn == "goat")
        {
            var acts = GoatActions(s);
            if (acts.Count == 1 && acts[0].Type == "goatPass") ApplyUnchecked(s, acts[0]);
            else break;
        }
        return true;
    }

    public static string Key(MoveAction a) => a.Type switch
    {
        "lionJump" => $"{a.Type}:{a.From}:{a.Over}:{a.To}",
        "lionStep" or "goatMove" => $"{a.Type}:{a.From}:{a.To}",
        "goatPlace" => $"{a.Type}:{a.To}",
        _ => a.Type,
    };
}
