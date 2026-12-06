import * as signalR from '@microsoft/signalr';
import { Injectable, computed, signal } from '@angular/core';
import { HUB_URL } from './api.config';
import { GameState } from './engine';
import type { Action } from './engine';

export type OnlineStatus = 'idle' | 'connecting' | 'searching' | 'playing' | 'finished';

interface MatchMessage { gameId: string; side: 'lion' | 'goat'; opponent: string; state: GameState; }

@Injectable({ providedIn: 'root' })
export class OnlineService {
  private conn?: signalR.HubConnection;

  readonly status = signal<OnlineStatus>('idle');
  readonly side = signal<'lion' | 'goat' | null>(null);
  readonly opponent = signal('');
  readonly gameId = signal('');
  /** Latest authoritative state from the server. */
  readonly state = signal<GameState | null>(null);
  readonly onlineCount = signal(0);
  readonly error = signal('');
  readonly result = signal<{ winner: string; reason: string } | null>(null);
  readonly active = computed(() => this.status() === 'playing' || this.status() === 'finished');

  /** Open the connection (once). Uses the login token, so you must be logged in. */
  async connect(): Promise<boolean> {
    if (this.conn?.state === signalR.HubConnectionState.Connected) return true;
    this.error.set('');
    const conn = new signalR.HubConnectionBuilder()
      .withUrl(HUB_URL, { accessTokenFactory: () => localStorage.getItem('lg_token') ?? '' })
      .withAutomaticReconnect()
      .build();

    conn.on('OnlineCount', (n: number) => this.onlineCount.set(n));
    conn.on('Waiting', () => this.status.set('searching'));
    conn.on('MatchFound', (m: MatchMessage) => {
      this.gameId.set(m.gameId);
      this.side.set(m.side);
      this.opponent.set(m.opponent);
      this.state.set(m.state);
      this.result.set(null);
      this.status.set(m.state.winner ? 'finished' : 'playing');
    });
    conn.on('StateUpdated', (m: { gameId: string; state: GameState }) => {
      if (m.gameId === this.gameId()) this.state.set(m.state);
    });
    conn.on('GameOver', (m: { gameId: string; winner: string; reason: string }) => {
      if (m.gameId !== this.gameId()) return;
      this.result.set({ winner: m.winner, reason: m.reason });
      this.status.set('finished');
    });
    conn.on('Error', (msg: string) => this.error.set(msg));
    conn.onclose(() => { if (this.status() === 'searching' || this.status() === 'connecting') this.status.set('idle'); });

    this.conn = conn;
    this.status.set('connecting');
    try {
      await conn.start();
      if (this.status() === 'connecting') this.status.set('idle');
      return true;
    } catch {
      this.status.set('idle');
      this.error.set('Cannot reach the game server. Is the API running, and are you logged in?');
      return false;
    }
  }

  async findMatch(): Promise<void> {
    if (!(await this.connect())) return;
    this.error.set('');
    this.status.set('searching');
    await this.conn!.invoke('FindMatch');
  }

  async cancel(): Promise<void> {
    await this.conn?.invoke('CancelSearch');
    this.status.set('idle');
  }

  async move(action: Action): Promise<void> {
    await this.conn?.invoke('MakeMove', this.gameId(), action);
  }

  async resign(): Promise<void> {
    await this.conn?.invoke('Resign', this.gameId());
  }

  /** Leave a finished game and go back to the lobby. */
  leave(): void {
    this.gameId.set(''); // ignore any late messages from the old game
    this.status.set('idle');
    this.state.set(null);
    this.side.set(null);
    this.result.set(null);
  }
}
