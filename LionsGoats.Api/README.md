# Lions & Goats API

ASP.NET Core 9 minimal API: accounts (JWT), guest play, saved games, leaderboard and live stats.

## Run
```
dotnet restore
dotnet run
```
API: http://localhost:5080. A local SQLite file (`lionsgoats.db`) is created automatically.
Test with `api.http` (VS Code "REST Client" extension) or any HTTP client.

## Endpoints
| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | /api/health | no | liveness check |
| POST | /api/auth/register | no | create account, returns token |
| POST | /api/auth/login | no | returns token |
| POST | /api/auth/guest | no | instant guest account |
| POST | /api/games | yes | save a finished game |
| GET | /api/me/history | yes | my record and last 20 games |
| GET | /api/leaderboard | no | top 20 registered players |
| GET | /api/stats | no | total games, games today, players |

## Production
Set these as environment variables on the host:
- `ConnectionStrings__Default` = `Host=...;Database=...;Username=...;Password=...;SSL Mode=Require` (PostgreSQL)
- `Jwt__Key` = a long random secret (32+ characters)
- `Cors__Origins__0` = your deployed Angular site, e.g. `https://yourname.github.io`

## Known limits
- Results are reported by the browser, so a determined user could fake them. Online matches (SignalR) will fix this by validating moves on the server.
- The database is created with `EnsureCreated()`. Switch to EF Core migrations before the schema changes.

## PostgreSQL and migrations (recommended for real use)
```
dotnet user-secrets set "ConnectionStrings:Default" "Host=...;Database=...;Username=...;Password=...;SSL Mode=Require"
dotnet tool install --global dotnet-ef        # once
dotnet ef migrations add Initial              # creates the Migrations folder
dotnet run                                    # applies the migrations on start
```
After any later change to Models.cs: `dotnet ef migrations add <Name>`, then `dotnet run`. See DATABASE.md.
