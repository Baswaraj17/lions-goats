import { DatePipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { API_URL } from '../api.config';
import { utcDate } from '../api.service';

type Tab = 'users' | 'games' | 'records' | 'logins';

interface Summary { users: number; guests: number; games: number; onlineGames: number; loginEvents: number; records: number; moves: number; }
interface UserRow { id: number; userName: string; isGuest: boolean; createdAt: string; lastLoginAt: string | null; games: number; wins: number; }
interface GameRow { id: number; playedAt: string; player: string; side: string; mode: string; difficulty: string; winner: string; reason: string; captured: number; plies: number; opponent: string | null; }
interface RecordRow { id: number; playedAt: string; mode: string; difficulty: string | null; lionType: string; goatType: string; winner: string | null; reason: string; moveCount: number; plies: number; durationSeconds: number; undos: number; engineVersion: string | null; }
interface LoginRow { id: number; at: string; player: string; kind: string; ipAddress: string | null; userAgent: string | null; }

/** Read-only view of the database tables. Only the account named in the API's Admin:UserName can open it. */
@Component({
  selector: 'app-admin',
  imports: [RouterLink, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel wide">
      <h1>⚙ Database</h1>
      @if (error()) {
        <p class="error">{{ error() }}</p>
      } @else {
        @if (summary(); as s) {
          <p class="muted">{{ s.users }} players · {{ s.guests }} guests · {{ s.games }} games ({{ s.onlineGames }} online) · {{ s.loginEvents }} log entries · {{ s.records }} full games · {{ s.moves }} moves stored</p>
        }
        <div class="choices">
          <button class="choice" [class.on]="tab() === 'users'" (click)="tab.set('users')">Users</button>
          <button class="choice" [class.on]="tab() === 'games'" (click)="tab.set('games')">Games</button>
          <button class="choice" [class.on]="tab() === 'records'" (click)="tab.set('records')">Full games</button>
          <button class="choice" [class.on]="tab() === 'logins'" (click)="tab.set('logins')">Login log</button>
          <button (click)="load()">↻ Refresh</button>
          <button class="primary" (click)="download()">⬇ Download training data</button>
        </div>

        <div class="scroll">
          @switch (tab()) {
            @case ('users') {
              <table>
                <thead><tr><th>Id</th><th>Name</th><th>Type</th><th>Created</th><th>Last login</th><th>Games</th><th>Wins</th></tr></thead>
                <tbody>
                  @for (u of users(); track u.id) {
                    <tr><td>{{ u.id }}</td><td>{{ u.userName }}</td><td>{{ u.isGuest ? 'guest' : 'player' }}</td>
                      <td>{{ date(u.createdAt) | date: 'short' }}</td><td>{{ u.lastLoginAt ? (date(u.lastLoginAt) | date: 'short') : '-' }}</td>
                      <td>{{ u.games }}</td><td>{{ u.wins }}</td></tr>
                  }
                </tbody>
              </table>
            }
            @case ('games') {
              <table>
                <thead><tr><th>Id</th><th>When</th><th>Player</th><th>Side</th><th>Mode</th><th>Level</th><th>Opponent</th><th>Winner</th><th>Reason</th><th>Captured</th><th>Turns</th></tr></thead>
                <tbody>
                  @for (g of games(); track g.id) {
                    <tr><td>{{ g.id }}</td><td>{{ date(g.playedAt) | date: 'short' }}</td><td>{{ g.player }}</td><td>{{ g.side }}</td>
                      <td>{{ g.mode }}</td><td>{{ g.difficulty }}</td><td>{{ g.opponent ?? '-' }}</td><td>{{ g.winner }}</td>
                      <td>{{ g.reason }}</td><td>{{ g.captured }}</td><td>{{ g.plies }}</td></tr>
                  }
                </tbody>
              </table>
            }
            @case ('records') {
              <table>
                <thead><tr><th>Id</th><th>When</th><th>Mode</th><th>Level</th><th>Lion</th><th>Goat</th><th>Winner</th><th>Reason</th><th>Moves</th><th>Seconds</th><th>Undos</th><th>Engine</th></tr></thead>
                <tbody>
                  @for (r of records(); track r.id) {
                    <tr><td>{{ r.id }}</td><td>{{ date(r.playedAt) | date: 'short' }}</td><td>{{ r.mode }}</td><td>{{ r.difficulty ?? '-' }}</td>
                      <td>{{ r.lionType }}</td><td>{{ r.goatType }}</td><td>{{ r.winner ?? '-' }}</td><td>{{ r.reason }}</td>
                      <td>{{ r.moveCount }}</td><td>{{ r.durationSeconds }}</td><td>{{ r.undos }}</td><td>{{ r.engineVersion ?? '-' }}</td></tr>
                  }
                </tbody>
              </table>
            }
            @case ('logins') {
              <table>
                <thead><tr><th>Id</th><th>When</th><th>Player</th><th>Event</th><th>IP</th><th>Browser</th></tr></thead>
                <tbody>
                  @for (l of logins(); track l.id) {
                    <tr><td>{{ l.id }}</td><td>{{ date(l.at) | date: 'medium' }}</td><td>{{ l.player }}</td><td>{{ l.kind }}</td>
                      <td>{{ l.ipAddress ?? '-' }}</td><td class="muted">{{ l.userAgent }}</td></tr>
                  }
                </tbody>
              </table>
            }
          }
        </div>
        <p class="muted">Showing the latest 200 rows of games and log entries. Passwords are stored only as hashes and are never shown.</p>
      }
      <div class="row"><a class="btn" routerLink="/home">← Back</a></div>
    </section>
  `,
})
export class AdminPage {
  private readonly http = inject(HttpClient);
  protected readonly date = utcDate;

  protected readonly tab = signal<Tab>('users');
  protected readonly summary = signal<Summary | null>(null);
  protected readonly users = signal<UserRow[]>([]);
  protected readonly games = signal<GameRow[]>([]);
  protected readonly records = signal<RecordRow[]>([]);
  protected readonly logins = signal<LoginRow[]>([]);
  protected readonly error = signal('');

  constructor() {
    void this.load();
  }

  /** Downloads every recorded game, one per line (JSON Lines): the training data. */
  protected async download(): Promise<void> {
    const headers = { Authorization: `Bearer ${localStorage.getItem('lg_token') ?? ''}` };
    try {
      const blob = await firstValueFrom(this.http.get(`${API_URL}/admin/export`, { headers, responseType: 'blob' }));
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'lions-goats-games.jsonl';
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      this.error.set('Could not download the data.');
    }
  }

  protected async load(): Promise<void> {
    const headers = { Authorization: `Bearer ${localStorage.getItem('lg_token') ?? ''}` };
    const get = <T>(path: string) => firstValueFrom(this.http.get<T>(`${API_URL}/admin/${path}`, { headers }));
    try {
      const [summary, users, games, records, logins] = await Promise.all([
        get<Summary>('summary'), get<UserRow[]>('users'), get<GameRow[]>('games'), get<RecordRow[]>('records'), get<LoginRow[]>('logins'),
      ]);
      this.summary.set(summary);
      this.users.set(users);
      this.games.set(games);
      this.records.set(records);
      this.logins.set(logins);
      this.error.set('');
    } catch (e) {
      this.error.set(e instanceof HttpErrorResponse && e.status === 403 ? 'Admin only.' : 'Could not load the data. Is the API running?');
    }
  }
}
