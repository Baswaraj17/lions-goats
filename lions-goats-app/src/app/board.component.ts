import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { BOARD } from './engine';
import { GameService } from './game.service';

const EDGES = BOARD.neighbors.flatMap((list, a) =>
  list.filter((b) => b > a).map((b) => ({ a: BOARD.nodes[a]!, b: BOARD.nodes[b]! })),
);

@Component({
  selector: 'app-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="60 20 380 460" class="board" role="img" aria-label="Lions and Goats board">
      @for (e of edges; track $index) {
        <line class="line" [attr.x1]="e.a.x" [attr.y1]="e.a.y" [attr.x2]="e.b.x" [attr.y2]="e.b.y" />
      }
      @for (n of nodes; track n.id) {
        <circle class="node" r="7" [attr.cx]="n.x" [attr.cy]="n.y"
          [attr.fill]="fill(n.id)" [class.selected]="game.selected() === n.id"
          (click)="game.click(n.id)" />
        @if (targetSet().has(n.id)) {
          <circle class="ring" r="12" [attr.cx]="n.x" [attr.cy]="n.y" />
        }
        <text class="piece" [attr.x]="n.x" [attr.y]="n.y + 1" [attr.font-size]="symbol(n.id).length > 2 ? 11 : 16">{{ symbol(n.id) }}</text>
      }
    </svg>
  `,
  styles: `
    .board { width: 100%; max-width: 480px; background: radial-gradient(circle at top left, #efd5a3, #d4a96d 40%, #b8844a);
      border: 5px solid #5d3a1a; border-radius: 14px; box-shadow: 0 10px 25px rgba(0,0,0,.35); touch-action: manipulation; }
    .line { stroke: #4a2f1d; stroke-width: 3; }
    .node { cursor: pointer; stroke: none; }
    .node.selected { stroke: #fff; stroke-width: 3; }
    .ring { fill: none; stroke: #4ad6ff; stroke-width: 3; pointer-events: none; }
    .piece { text-anchor: middle; dominant-baseline: central; pointer-events: none; user-select: none; }
  `,
})
export class BoardComponent {
  protected readonly game = inject(GameService);
  protected readonly nodes = BOARD.nodes;
  protected readonly edges = EDGES;
  protected readonly targetSet = computed(() => new Set(this.game.targets()));

  protected symbol(id: number): string {
    const s = this.game.state();
    const lions = (s.lions[0] === id ? 1 : 0) + (s.lions[1] === id ? 1 : 0);
    return lions === 2 ? '🦁🦁' : lions === 1 ? '🦁' : s.goats[id] ? '🐐' : '';
  }
  protected fill(id: number): string {
    const s = this.game.state();
    if (s.lions[0] === id || s.lions[1] === id) return '#ffd34d';
    return s.goats[id] ? '#7ddc83' : '#cc2222';
  }
}
