import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { AI_VERSION, Action, Difficulty, GameState, NodeId, Side, applyAction, chooseAction, legalActions, newGame, phaseOf, positionKey } from './engine';
import { ApiService } from './api.service';
import { ConfirmService } from './confirm.service';
import type { RecordMove } from './api.service';
import { OnlineService } from './online.service';

/** Which side the human plays: 'both' = two players on one screen. */
export type HumanSide = Side | 'both';

@Injectable({ providedIn: 'root' })
export class GameService {
  private readonly api = inject(ApiService);
  private readonly online = inject(OnlineService);
  private readonly confirm = inject(ConfirmService);

  // ---- recording: every move of the game is kept so it can be uploaded ----
  private moves: RecordMove[] = [];
  private undos = 0;
  private submitted = false;
  private gameStartedAt = Date.now();
  private turnStartedAt = performance.now();
  private aiThinkMs: number | null = null;

  private resetRecording(): void {
    this.moves = [];
    this.undos = 0;
    this.submitted = false;
    this.gameStartedAt = Date.now();
    this.turnStartedAt = performance.now();
    this.aiThinkMs = null;
  }

  /** Upload the game so far. A finished game always counts; a game left early only if it got going. */
  private submitRecord(finished: boolean): void {
    if (this.online.active() || this.submitted || this.moves.length === 0) return;
    if (!finished && this.moves.length < 10) return;
    this.submitted = true;
    const human = this.human();
    void this.api.saveRecord({
      mode: human === 'both' ? 'local' : 'computer',
      difficulty: human === 'both' ? undefined : this.difficulty(),
      humanSide: human === 'both' ? undefined : human,
      config: this.state().config,
      moves: this.moves,
      undos: this.undos,
      durationSeconds: Math.round((Date.now() - this.gameStartedAt) / 1000),
      engineVersion: human === 'both' ? undefined : AI_VERSION,
    });
  }

  constructor() {
    // online games: the server is the referee, so show whatever state it sends
    effect(() => {
      const s = this.online.state();
      if (s && this.online.active()) {
        this.human.set('both'); // no computer, no local undo
        this.state.set(s);
        this.selected.set(null);
        if (s.winner) void this.api.refresh();
      }
    });
  }
  readonly state = signal<GameState>(newGame());
  readonly selected = signal<NodeId | null>(null);
  /** How often each position has occurred; the AI avoids repeating them. */
  private history = new Map<string, number>();
  /** Earlier positions, for undo. */
  private readonly past = signal<GameState[]>([]);
  readonly human = signal<HumanSide>('lion');
  readonly difficulty = signal<Difficulty>('medium');

  readonly isAiTurn = computed(() => {
    const s = this.state();
    return this.human() !== 'both' && !s.winner && s.turn !== this.human();
  });

  readonly actions = computed(() => legalActions(this.state()));
  readonly phase = computed(() => phaseOf(this.state()));

  /** Points the selected piece can move to (drawn as blue rings). */
  readonly targets = computed<NodeId[]>(() => {
    const from = this.selected();
    if (from === null) return [];
    return this.actions().flatMap((a) =>
      (a.type === 'lionStep' || a.type === 'lionJump' || a.type === 'goatMove') && a.from === from ? [a.to] : [],
    );
  });

  readonly message = computed(() => {
    const s = this.state();
    if (s.winner) return this.endMessage(s);
    if (this.isAiTurn()) return '🤖 Computer is thinking…';
    if (this.online.active() && s.turn !== this.online.side()) return `⏳ Waiting for ${this.online.opponent()}…`;
    if (s.turn === 'lion') {
      return this.selected() !== null ? 'Click a blue ring to move.' : 'Click a 🦁 to select it.';
    }
    if (this.phase() === 'placement') return 'Click any empty point to place a goat.';
    return this.selected() !== null ? 'Click a blue ring to move.' : 'Click a 🐐 to select it.';
  });

  /**
   * Which earlier position undo returns to (-1 = none). Two players: one move back.
   * Against the computer: back to your own last turn, so your move and its reply are both undone.
   * Never allowed once the game is over, so results can't be undone after they are saved.
   */
  private readonly undoIndex = computed(() => {
    const past = this.past();
    if (this.state().winner || this.isAiTurn() || this.online.active()) return -1;
    const human = this.human();
    if (human === 'both') return past.length - 1;
    for (let i = past.length - 1; i >= 0; i--) if (past[i]!.turn === human) return i;
    return -1;
  });
  readonly canUndo = computed(() => this.undoIndex() >= 0);

  undo(): void {
    const i = this.undoIndex();
    if (i < 0) return;
    const past = this.past();
    this.state.set(past[i]!);
    this.past.set(past.slice(0, i));
    this.moves.length = i; // past[i] is the position after i moves
    this.undos++;
    this.turnStartedAt = performance.now();
    this.selected.set(null);
    this.history.clear();
    for (const s of past.slice(1, i + 1)) {
      const key = positionKey(s);
      this.history.set(key, (this.history.get(key) ?? 0) + 1);
    }
  }

  /** True while a game is under way that would be lost by leaving. */
  readonly inProgress = computed(() => {
    const s = this.state();
    if (s.winner) return false;
    if (this.online.active()) return this.online.status() === 'playing';
    return s.plies > 0;
  });

  /** Ask before abandoning a running game. Returns true if it is fine to leave. */
  async confirmLeave(): Promise<boolean> {
    if (!this.inProgress()) return true;
    const online = this.online.active();
    const ok = await this.confirm.ask(
      online
        ? 'Do you want to end this game? You will resign and your opponent wins.'
        : 'Do you want to end this game? Your progress will be lost.',
    );
    if (!ok) return false;
    if (online) {
      await this.online.resign();
      this.online.leave();
    }
    this.submitRecord(false);
    this.state.set(newGame());
    this.past.set([]);
    this.history.clear();
    this.selected.set(null);
    this.resetRecording();
    return true;
  }

  private endMessage(s: GameState): string {
    const base =
      s.winner === 'lion' ? `🦁 Lions win! ${s.goatsCaptured} goats captured.`
      : s.winner === 'goat' ? '🐐 Goats win! Both lions are trapped.'
      : 'Draw: move limit reached.';
    if (!this.online.active()) return base;

    const r = this.online.result();
    if (!r) return '🏁 Game over.'; // the server's result arrives a moment after the final move
    const me = this.online.side();
    const opponent = this.online.opponent();
    if (r.reason === 'resigned') {
      return r.winner === me ? `🎉 ${opponent} resigned. You win!` : 'You resigned. Your opponent wins.';
    }
    if (r.reason === 'disconnected') {
      return r.winner === me ? `🎉 ${opponent} left the game. You win!` : 'You were disconnected for too long. You lost.';
    }
    if (r.winner === 'draw') return base;
    return `${r.winner === me ? '🎉 You win!' : 'You lose.'} ${base}`;
  }

  reset(): void {
    this.submitRecord(this.state().winner !== null);
    this.resetRecording();
    this.state.set(newGame());
    this.past.set([]);
    this.history.clear();
    this.selected.set(null);
    this.scheduleAi();
  }

  /** Start a fresh game with the chosen side and level. */
  start(human: HumanSide, difficulty: Difficulty): void {
    this.human.set(human);
    this.difficulty.set(difficulty);
    this.reset();
  }

  setHuman(side: HumanSide): void {
    this.human.set(side);
    this.reset();
  }

  setDifficulty(d: Difficulty): void {
    this.difficulty.set(d);
    this.reset();
  }

  private scheduleAi(): void {
    if (!this.isAiTurn()) return;
    setTimeout(() => {
      if (!this.isAiTurn()) return;
      const t0 = performance.now();
      const action = chooseAction(this.state(), this.difficulty(), { history: this.history });
      this.aiThinkMs = Math.round(performance.now() - t0);
      this.play(action);
    }, 450);
  }

  click(id: NodeId): void {
    const s = this.state();
    if (s.winner || this.isAiTurn()) return;
    if (this.online.active() && s.turn !== this.online.side()) return; // not your turn online
    const acts = this.actions();

    if (s.turn === 'goat' && this.phase() === 'placement') {
      const place = acts.find((a) => a.type === 'goatPlace' && a.to === id);
      if (place) this.play(place);
      return;
    }

    const from = this.selected();
    const move = from === null ? undefined : acts.find((a) => 'from' in a && a.from === from && 'to' in a && a.to === id);
    if (move) return this.play(move);

    // otherwise (re)select one of the mover's own pieces
    const own = acts.some((a) => 'from' in a && a.from === id);
    this.selected.set(own ? id : null);
  }

  private play(action: Action): void {
    if (this.online.active()) {
      void this.online.move(action); // the server validates it and sends the new state back
      return;
    }
    let next = applyAction(this.state(), action);
    // goats with no move simply pass (very rare)
    while (!next.winner) {
      const acts = legalActions(next);
      if (acts.length === 1 && acts[0]!.type === 'goatPass') next = applyAction(next, acts[0]!);
      else break;
    }
    const finished = !this.state().winner && next.winner;
    // keep the move, and how long it took to choose
    const thinkMs = this.aiThinkMs ?? Math.round(performance.now() - this.turnStartedAt);
    this.aiThinkMs = null;
    this.moves.push({
      type: action.type,
      from: 'from' in action ? action.from : undefined,
      over: 'over' in action ? action.over : undefined,
      to: 'to' in action ? action.to : undefined,
      thinkMs,
    });
    this.past.update((p) => [...p, this.state()]);
    this.state.set(next);
    if (finished) this.submitRecord(true); // saves the whole game, and the leaderboard result
    this.turnStartedAt = performance.now();
    const key = positionKey(next);
    this.history.set(key, (this.history.get(key) ?? 0) + 1);
    this.selected.set(null);
    this.scheduleAi();
  }
}
