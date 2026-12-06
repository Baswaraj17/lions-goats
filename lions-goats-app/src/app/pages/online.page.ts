import { ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { OnlineService } from '../online.service';

@Component({
  selector: 'app-online',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel narrow">
      <h1>🌐 Play online</h1>
      <p class="muted">Play a real person on another device. Sides are chosen at random.</p>
      <p class="muted">{{ online.onlineCount() }} player(s) online now</p>

      @if (online.status() === 'searching') {
        <p class="message">⏳ Looking for an opponent…</p>
        <div class="form"><button (click)="online.cancel()">Cancel</button></div>
      } @else {
        <div class="form">
          <button class="primary big" [disabled]="online.status() === 'connecting'" (click)="online.findMatch()">⚔ Find opponent</button>
          <a class="btn" routerLink="/home">← Back</a>
        </div>
      }
      @if (online.error()) { <p class="error">{{ online.error() }}</p> }
      <p class="muted">Tip: open the game in a second browser or on your phone, log in as a different player, and press Find opponent on both.</p>
    </section>
  `,
})
export class OnlinePage {
  protected readonly online = inject(OnlineService);
  private readonly router = inject(Router);

  constructor() {
    void this.online.connect();
    // as soon as a match is found (or an unfinished game is resumed), go to the board
    effect(() => {
      if (this.online.status() === 'playing') void this.router.navigateByUrl('/play');
    });
  }
}
