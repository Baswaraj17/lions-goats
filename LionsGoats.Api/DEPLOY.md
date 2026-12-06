# Publishing Lions & Goats for everyone

Three parts go online: the **database**, the **API**, and the **website**.

## 1. Choose the database
| | PostgreSQL on Neon | SQL Server on Azure SQL |
|---|---|---|
| Cost | Free tier, no card | Free monthly allowance, needs an Azure account |
| View data with | pgAdmin or DBeaver | SQL Server Management Studio (SSMS) |
| Connection string starts with | `Host=` | `Server=` |

The API picks the database from the connection string, so no code changes either way.
Do not mix them: create the migrations (below) against the database you will really use.

PostgreSQL:
`Host=ep-xxxx.neon.tech;Database=neondb;Username=...;Password=...;SSL Mode=Require`

Azure SQL:
`Server=tcp:YOURSERVER.database.windows.net,1433;Initial Catalog=lionsgoats;User ID=...;Password=...;Encrypt=True;`

Local SQL Server / LocalDB for development (view in SSMS):
`Server=(localdb)\MSSQLLocalDB;Database=LionsGoats;Trusted_Connection=True;TrustServerCertificate=True`

## 2. Create the tables (once, on your computer)
```
dotnet user-secrets set "ConnectionStrings:Default" "<your connection string>"
dotnet tool install --global dotnet-ef
dotnet ef migrations add Initial
dotnet run
```
`dotnet run` applies the migrations. After any later change to `Models.cs`: `dotnet ef migrations add <Name>`.

## 3. Publish the API
Any host that runs Docker works with the included `Dockerfile` (Render, Railway, Fly.io, Azure Container Apps),
and Azure App Service works without it. Set these environment variables on the host:

| Variable | Value |
|---|---|
| `ConnectionStrings__Default` | your connection string |
| `Jwt__Key` | a long random secret, 32+ characters (the API refuses to start in production without one) |
| `Cors__Origins__0` | your website address, e.g. `https://yourname.github.io` (no path, no trailing slash) |
| `Admin__UserName` | your admin account name (register it first) |
| `Guests__Enabled` | `false` to stop the server creating guest accounts (default `true`) |

Check `https://YOUR-API/api/health` shows `{"status":"ok"}`.
Free hosts put idle apps to sleep, so the first request after a pause can take about a minute.

## 4. Publish the website
1. Set `PRODUCTION_API` in `src/app/api.config.ts` to `https://YOUR-API/api`.
2. `npx ng build --base-href /YOUR-REPO-NAME/`
3. Publish the folder `dist/lions-goats-app/browser` (GitHub Pages, Netlify, Vercel or Azure Static Web Apps).

## Built-in protection
Rate limits per visitor (sign-up and login are the strictest), a small request-size limit, every move re-checked on the
server, passwords stored as hashes, admin pages locked to one account, login log entries deleted after 180 days,
and guests who never played deleted after 30 days.
