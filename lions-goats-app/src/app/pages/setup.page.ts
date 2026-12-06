import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Difficulty } from '../engine';
import { GameService } from '../game.service';

@Component({
  selector: 'app-setup',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel narrow">
      <h1>Game setup</h1>

      <h2>1. Opponent</h2>
      <div class="choices">
        <button class="choice" [class.on]="mode() === 'computer'" (click)="mode.set('computer')">🤖 Computer</button>
        <button class="choice" [class.on]="mode() === 'two'" (click)="mode.set('two')">👥 Two players</button>
      </div>

      @if (mode() === 'computer') {
        <h2>2. Your side</h2>
        <div class="choices">
          <button class="choice" [class.on]="side() === 'lion'" (click)="side.set('lion')">🦁 Lions</button>
          <button class="choice" [class.on]="side() === 'goat'" (click)="side.set('goat')">🐐 Goats</button>
        </div>
        <p class="muted">{{ side() === 'lion' ? 'Capture goats by jumping over them.' : 'Surround and trap both lions.' }} Lions move first.</p>

        <h2>3. Level</h2>
        <div class="choices">
          @for (l of levels; track l.value) {
            <button class="choice" [class.on]="level() === l.value" (click)="level.set(l.value)">{{ l.label }}</button>
          }
        </div>
        <p class="muted">{{ levelHelp() }}</p>
      }

      <div class="form">
        <button class="primary big" (click)="start()">▶ Start game</button>
        <a class="btn" routerLink="/home">← Back</a>
      </div>
    </section>
  `,
})
export class SetupPage {
  private readonly game = inject(GameService);
  private readonly router = inject(Router);

  protected readonly mode = signal<'computer' | 'two'>('computer');
  protected readonly side = signal<'lion' | 'goat'>('lion');
  protected readonly level = signal<Difficulty>('medium');
  protected readonly levels: { value: Difficulty; label: string }[] = [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' },
  ];

  protected levelHelp(): string {
    return { easy: 'Relaxed: makes mistakes. Good for learning.', medium: 'A fair opponent that plans a few moves ahead.', hard: 'Thinks deeply and plays to trap you.' }[this.level()];
  }

  protected start(): void {
    this.game.start(this.mode() === 'two' ? 'both' : this.side(), this.level());
    void this.router.navigateByUrl('/play');
  }
}
