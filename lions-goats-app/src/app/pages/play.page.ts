import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { BoardComponent } from '../board.component';
import { ConfirmService } from '../confirm.service';
import { GameService } from '../game.service';
import { OnlineService } from '../online.service';

@Component({
  selector: 'app-play',
  imports: [BoardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel">
      <p class="muted modeline">{{ modeLabel() }}</p>
      <div class="status-row">
        <span class="badge" [class.lion]="!game.state().winner && game.state().turn === 'lion'" [class.goat]="!game.state().winner && game.state().turn === 'goat'" [class.over]="game.state().winner">
          {{ game.state().winner ? '🏁 Game over' : game.state().turn === 'lion' ? "🦁 Lion's turn" : "🐐 Goat's turn" }}
        </span>
        <div class="counters">
          <span>Goats placed: <b>{{ placed() }}</b>/{{ game.state().config.totalGoats }}</span>
          <span>Captured: <b>{{ game.state().goatsCaptured }}</b>/{{ game.state().config.capturesToWin }}</span>
        </div>
      </div>
      <p class="message" [class.win]="game.state().winner">{{ game.message() }}</p>
      @if (online.active()) {
        @if (online.result(); as r) {
          @if (r.reason === 'normal') { <p class="muted">The result was saved.</p> }
        }
        <div class="row">
          @if (online.status() === 'finished') {
            <button class="primary" (click)="lobby()">← Back to lobby</button>
          } @else {
            <button (click)="resign()">🏳 Resign</button>
          }
        </div>
      } @else {
      <div class="row">
        <button (click)="game.undo()" [disabled]="!game.canUndo()" title="Undo (Ctrl+Z)">↶ Undo</button>
        <button (click)="restart()">{{ game.state().winner ? '↻ Play again' : 'Reset' }}</button>
        <button (click)="menu()">☰ Menu</button>
      </div>
      }
    </section>
    <app-board />
  `,
})
export class PlayPage {
  protected readonly game = inject(GameService);
  protected readonly online = inject(OnlineService);
  private readonly confirm = inject(ConfirmService);
  private readonly router = inject(Router);

  protected readonly placed = computed(() => this.game.state().config.totalGoats - this.game.state().goatsInHand);
  protected readonly modeLabel = computed(() => {
    if (this.online.active()) return `🌐 Online · you are the ${this.online.side() === 'lion' ? '🦁 Lions' : '🐐 Goats'} vs ${this.online.opponent()}`;
    const h = this.game.human();
    return h === 'both' ? '👥 Two players' : `${h === 'lion' ? '🦁 You are the Lions' : '🐐 You are the Goats'} · vs computer (${this.game.difficulty()})`;
  });

  protected async resign(): Promise<void> {
    if (await this.confirm.ask('Do you want to end this game? You will resign and your opponent wins.')) {
      await this.online.resign();
    }
  }

  protected async restart(): Promise<void> {
    if (this.game.inProgress() && !(await this.confirm.ask('Do you want to restart? Your progress will be lost.'))) return;
    this.game.reset();
  }

  protected lobby(): void {
    this.online.leave();
    void this.router.navigateByUrl('/online');
  }

  protected menu(): void {
    void this.router.navigateByUrl('/setup');
  }
}
