import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BOARD, DEFAULT_CONFIG } from '../engine';

@Component({
  selector: 'app-rules',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel wide">
      <h1>📖 Rules</h1>
      <p class="muted">Read these before your first game.</p>
      <div class="grid">
        <div class="card"><h2>🎯 Objective</h2><ul>
          <li><b>Lions:</b> capture <b>{{ cfg.capturesToWin }} goats</b>.</li>
          <li><b>Goats:</b> trap both lions so neither can move.</li>
          <li>If nobody wins after {{ cfg.maxPlies / 2 }} moves each, it's a draw.</li></ul></div>
        <div class="card"><h2>🎲 Setup</h2><ul>
          <li>Both lions start on the centre point.</li>
          <li>{{ ring }} goats start around the centre; {{ cfg.totalGoats }} in total.</li>
          <li>Lions always play first, then turns alternate.</li></ul></div>
        <div class="card"><h2>🦁 Lions</h2><ul>
          <li>Step to a connected empty point.</li>
          <li>Or jump over an adjacent goat, in a straight line, onto the empty point behind it. That goat is captured.</li>
          <li>Capturing is optional, but only <b>one jump per turn</b>.</li>
          <li>Lions can never share a point (after the first move).</li></ul></div>
        <div class="card"><h2>🐐 Goats</h2><ul>
          <li>Place one goat on any empty point each turn.</li>
          <li>Once all goats are placed, move one goat one step along a line.</li>
          <li>Goats cannot jump or capture.</li>
          <li>Trap both lions to win.</li></ul></div>
        <div class="card"><h2>❌ Not allowed</h2><ul>
          <li>Moving onto an occupied point.</li>
          <li>Moving where no line exists.</li>
          <li>Jumping an empty point, a lion, or onto an occupied point.</li></ul></div>
        <div class="card"><h2>💡 Tips</h2><ul>
          <li><b>Lions:</b> stay mobile and look for goats with an empty point behind them.</li>
          <li><b>Goats:</b> keep goats in pairs so nothing can be jumped.</li>
          <li><b>Goats:</b> corners are dangerous for lions. Squeeze them into small spaces; a bait goat can be worth it.</li>
          <li>Use <b>Undo</b> (or Ctrl+Z) to take back a move before the game ends.</li></ul></div>
      </div>
      <div class="row footer">
        <a class="btn primary" routerLink="/setup">▶ Start game</a>
        <a class="btn" routerLink="/home">← Back to menu</a>
      </div>
    </section>
  `,
})
export class RulesPage {
  protected readonly cfg = DEFAULT_CONFIG;
  protected readonly ring = BOARD.neighbors[BOARD.center]!.length;
}
