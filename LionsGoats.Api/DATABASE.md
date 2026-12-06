# Database design

PostgreSQL is the production database. SQLite is only a quick local fallback.

| Table | One row per | Purpose |
|---|---|---|
| Users | account (player or guest) | who plays |
| LoginEvents | register / login / guest / failed login | account activity log |
| GameRecords | game (any mode) | rules used, who played, result, duration, undos, engine version |
| GameMoves | move | every move: side, type, from / over / to point, think time (ms) |
| Games | player per game | leaderboard results (links to GameRecords) |

Positions are not stored. Replaying a game's moves with the engine rebuilds every position, which keeps the
tables small (about 150 short rows per game).

## How games get in
- **Online:** the server is the referee and records every move itself.
- **Computer / two players on one screen:** the browser uploads the move list when the game ends, or is left.
  The server replays it with the real rules and rejects any illegal game, so every stored game is a legal game.
- Players who choose "Continue without saving" are never recorded.

## Export for training
Admin page, "Download training data", or `GET /api/admin/export?mode=online&since=2026-01-01` (admin login).
One game per line (JSON Lines): rules, result, and the full move list with think times.

## Scaling notes
- Ids are 64-bit; GameRecords are indexed by date and mode; moves are keyed by (game, move number).
- Millions of games are fine in PostgreSQL. Later: partition GameMoves by month and archive old months.
- Use EF Core migrations for every schema change (commands in the README).
