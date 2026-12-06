using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace LionsGoats.Api;

/// <summary>Real-time endpoint for online matches. Requires a logged-in user (guests included).</summary>
[Authorize]
public class GameHub(GameManager games) : Hub
{
    int UserId => int.Parse(Context.User!.FindFirst(ClaimTypes.NameIdentifier)!.Value);
    string UserName => Context.User!.FindFirst(ClaimTypes.Name)?.Value ?? "Player";

    public override async Task OnConnectedAsync()
    {
        await games.ConnectedAsync(UserId, Context.ConnectionId);
        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        await games.DisconnectedAsync(UserId, Context.ConnectionId);
        await base.OnDisconnectedAsync(exception);
    }

    public Task FindMatch() => games.FindMatchAsync(UserId, UserName, Context.ConnectionId);

    public Task CancelSearch()
    {
        games.CancelSearch(UserId);
        return Task.CompletedTask;
    }

    public async Task MakeMove(string gameId, MoveAction action)
    {
        var error = await games.MoveAsync(gameId, UserId, action);
        if (error != null) await Clients.Caller.SendAsync("Error", error);
    }

    public Task Resign(string gameId) => games.ResignAsync(gameId, UserId);
}
