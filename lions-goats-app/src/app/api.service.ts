import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from './api.config';

export interface AuthUser { userName: string; isGuest: boolean; isAdmin?: boolean; }
export interface RecentGame { player: string; side: string; mode: string; difficulty: string; won: boolean; draw: boolean; playedAt: string; }

/** Dates from the server are UTC; SQLite sends them without a 'Z', so add it. */
export const utcDate = (s: string): Date => new Date(/[zZ]|[+-]\d\d:\d\d$/.test(s) ? s : s + 'Z');
export interface Stats { totalGames: number; gamesToday: number; players: number; guests: number; online: number; }
export interface LeaderRow { player: string; games: number; wins: number; score: number; }
export interface RecordMove { type: string; from?: number; over?: number; to?: number; thinkMs: number; }
export interface RecordDto {
  mode: 'computer' | 'local';
  difficulty?: string;
  humanSide?: string;
  config: object;
  moves: RecordMove[];
  undos: number;
  durationSeconds: number;
  engineVersion?: string;
}
export interface GameResultDto { side: string; difficulty: string; winner: string; captured: number; plies: number; }

const TOKEN_KEY = 'lg_token';
const USER_KEY = 'lg_user';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);

  readonly user = signal<AuthUser | null>(this.loadUser());
  readonly stats = signal<Stats | null>(null);
  readonly leaderboard = signal<LeaderRow[]>([]);
  readonly recent = signal<RecentGame[]>([]);
  readonly offline = signal(false);
  /** True when the player chose to continue without an account. */
  readonly skipped = signal(false);
  readonly error = signal('');
  readonly busy = signal(false);

  constructor() {
    void this.refresh();
  }

  register(userName: string, password: string) { return this.authenticate('register', { userName, password }); }
  login(userName: string, password: string) { return this.authenticate('login', { userName, password }); }
  guest() { return this.authenticate('guest'); }

  logout(): void {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    this.user.set(null);
    this.skipped.set(false);
  }

  /** Reload the home-page stats and the leaderboard. */
  async refresh(): Promise<void> {
    try {
      const [stats, board, recent] = await Promise.all([
        firstValueFrom(this.http.get<Stats>(`${API_URL}/stats`)),
        firstValueFrom(this.http.get<LeaderRow[]>(`${API_URL}/leaderboard`)),
        firstValueFrom(this.http.get<RecentGame[]>(`${API_URL}/recent`)),
      ]);
      this.stats.set(stats);
      this.leaderboard.set(board);
      this.recent.set(recent);
      this.offline.set(false);
    } catch {
      this.offline.set(true);
    }
  }

  /** Save a finished game for the logged-in player. Silent if logged out or offline. */
  async saveGame(result: GameResultDto): Promise<void> {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) return;
    try {
      await firstValueFrom(
        this.http.post(`${API_URL}/games`, result, { headers: { Authorization: `Bearer ${token}` } }),
      );
      await this.refresh();
    } catch (e) {
      if (e instanceof HttpErrorResponse && e.status === 401) this.logout(); // token expired
    }
  }

  /**
   * Upload a full game (every move) for the logged-in player. The server replays it with the real rules,
   * so only legal games are stored, and it works out the winner itself. Silent if logged out or offline.
   */
  async saveRecord(record: RecordDto): Promise<void> {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) return;
    try {
      await firstValueFrom(
        this.http.post(`${API_URL}/records`, record, { headers: { Authorization: `Bearer ${token}` } }),
      );
      await this.refresh();
    } catch (e) {
      if (e instanceof HttpErrorResponse && e.status === 401) this.logout(); // token expired
    }
  }

  private async authenticate(path: string, body: object = {}): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      const r = await firstValueFrom(
        this.http.post<{ token: string; userName: string; isGuest: boolean; isAdmin: boolean }>(`${API_URL}/auth/${path}`, body),
      );
      const user: AuthUser = { userName: r.userName, isGuest: r.isGuest, isAdmin: r.isAdmin };
      localStorage.setItem(TOKEN_KEY, r.token);
      localStorage.setItem(USER_KEY, JSON.stringify(user));
      this.user.set(user);
      void this.refresh();
    } catch (e) {
      this.error.set(this.message(e));
    } finally {
      this.busy.set(false);
    }
  }

  private message(e: unknown): string {
    if (e instanceof HttpErrorResponse) {
      if (e.status === 0) return 'Cannot reach the server. Is the API running?';
      return e.error?.error ?? 'Something went wrong.';
    }
    return 'Something went wrong.';
  }

  private loadUser(): AuthUser | null {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw && localStorage.getItem(TOKEN_KEY) ? (JSON.parse(raw) as AuthUser) : null;
    } catch {
      return null;
    }
  }
}
