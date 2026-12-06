import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { ApiService, utcDate } from '../api.service';

@Component({
  selector: 'app-home',
  imports: [RouterLink, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel narrow">
      <h1>Lions &amp; Goats</h1>
      <p class="muted">A strategy game: two lions hunt 24 goats, and the goats try to trap them.</p>
      <div class="form">
        <a class="btn primary big" routerLink="/setup">▶ Play</a>
        <a class="btn" routerLink="/online">🌐 Play online</a>
        <a class="btn" routerLink="/rules">📖 How to play</a>
      </div>
      @if (!api.user()) { <p class="muted">You're playing without an account. <a routerLink="/login">Log in</a> to save results.</p> }
    </section>

    <section class="panel narrow">
      @if (api.stats(); as s) {
        <p class="muted">{{ s.totalGames }} games played · {{ s.gamesToday }} today · {{ s.players }} players · {{ s.online }} online</p>
      }
      <h2>🏆 Leaderboard</h2>
      @if (api.leaderboard().length) {
        <table>
          <thead><tr><th>#</th><th>Player</th><th>Wins</th><th>Score</th></tr></thead>
          <tbody>
            @for (r of api.leaderboard(); track r.player; let i = $index) {
              <tr><td>{{ i + 1 }}</td><td>{{ r.player }}</td><td>{{ r.wins }}/{{ r.games }}</td><td>{{ r.score }}</td></tr>
            }
          </tbody>
        </table>
      } @else {
        <p class="muted">{{ api.offline() ? 'Server offline.' : 'No ranked games yet. Be the first!' }}</p>
      }
      <p class="muted">Only registered players are ranked (guests are not). Score: a win is 1 point on Easy, 2 on Medium and 3 on Hard or Online.</p>
    </section>

    <section class="panel narrow">
      <h2>🕒 Recent games</h2>
      @if (api.recent().length) {
        <table>
          <tbody>
            @for (g of api.recent(); track $index) {
              <tr>
                <td>{{ g.player }}</td>
                <td>{{ g.side === 'lion' ? '🦁' : '🐐' }}</td>
                <td>{{ g.mode === 'online' ? '🌐 online' : g.difficulty }}</td>
                <td>{{ g.draw ? 'Draw' : g.won ? 'Won' : 'Lost' }}</td>
                <td class="muted">{{ date(g.playedAt) | date: 'short' }}</td>
              </tr>
            }
          </tbody>
        </table>
      } @else {
        <p class="muted">No games saved yet.</p>
      }
    </section>
  `,
})
export class HomePage {
  protected readonly api = inject(ApiService);
  protected readonly date = utcDate;
}
