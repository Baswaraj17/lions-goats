using Microsoft.Extensions.DependencyInjection;

namespace LionsGoats.Api;

/// <summary>Saves finished online games. The server records the result, so it cannot be faked.</summary>
public class EfGameResultStore(IServiceScopeFactory scopes) : IGameResultStore
{
    public async Task<long> SaveRecordAsync(GameRecordData d)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDb>();
        var record = new GameRecord
        {
            PlayedAt = d.PlayedAt,
            Mode = d.Mode,
            Difficulty = d.Difficulty,
            LionUserId = d.LionUserId,
            GoatUserId = d.GoatUserId,
            SubmittedByUserId = d.SubmittedByUserId,
            LionType = d.LionType,
            GoatType = d.GoatType,
            Winner = d.Winner,
            Reason = d.Reason,
            Captured = d.Captured,
            Plies = d.Plies,
            MoveCount = d.Moves.Count,
            DurationSeconds = d.DurationSeconds,
            Undos = d.Undos,
            TotalGoats = d.Config.TotalGoats,
            CapturesToWin = d.Config.CapturesToWin,
            MaxPlies = d.Config.MaxPlies,
            MandatoryCapture = d.Config.MandatoryCapture,
            EngineVersion = d.EngineVersion,
            Moves = d.Moves.Select(m => new GameMove
            {
                Ply = m.Ply, Side = m.Side, Type = m.Type,
                FromNode = m.From, OverNode = m.Over, ToNode = m.To, ThinkMs = m.ThinkMs,
            }).ToList(),
        };
        db.GameRecords.Add(record);
        await db.SaveChangesAsync();
        return record.Id;
    }

    public async Task SaveAsync(IReadOnlyList<FinishedGame> results)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDb>();
        foreach (var r in results)
        {
            db.Games.Add(new GameResult
            {
                UserId = r.UserId,
                Side = r.Side,
                Difficulty = r.Difficulty,
                Mode = r.Mode,
                Reason = r.Reason,
                OpponentUserId = r.OpponentUserId,
                GameRecordId = r.RecordId,
                Winner = r.Winner,
                Captured = r.Captured,
                Plies = r.Plies,
            });
        }
        await db.SaveChangesAsync();
    }
}
