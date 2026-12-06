import { BOARD } from "./board";
import { applyAction, isEmpty, legalActions } from "./engine";
import type { Action, GameState, NodeId } from "./types";

/** Bump this whenever the computer opponent changes, so recorded games say which version played. */
export const AI_VERSION = '1.0';

export type Difficulty = "easy" | "medium" | "hard";

interface Level {
  depth: number; // max search depth (plies)
  timeMs: number; // time budget (0 = no limit, fixed depth)
  margin: number; // pick randomly among moves within this score of the best
  blunder: number; // chance of a purely random move
}

const LEVELS: Record<Difficulty, Level> = {
  easy: { depth: 1, timeMs: 0, margin: 60, blunder: 0.25 },
  medium: { depth: 3, timeMs: 0, margin: 12, blunder: 0 },
  hard: { depth: 8, timeMs: 700, margin: 4, blunder: 0 },
};

export interface AiOptions {
  rand?: () => number;
  /** How many times each position has already occurred; repeats are discouraged. */
  history?: Map<string, number>;
  /** Override the time budget (tests / simulations). */
  timeMs?: number;
}

const WIN = 10000;

export function positionKey(s: GameState): string {
  return `${s.turn}|${[...s.lions].sort().join(",")}|${s.goats.map((g) => (g ? 1 : 0)).join("")}|${s.goatsInHand}`;
}

/** Empty points the lions can still reach by steps or jumps (shrinks as goats squeeze them). */
function lionArea(s: GameState): number {
  const seen = new Set<NodeId>(s.lions);
  const stack = [...seen];
  while (stack.length) {
    const p = stack.pop()!;
    for (const nb of BOARD.neighbors[p]!) {
      if (isEmpty(s, nb) && !seen.has(nb)) (seen.add(nb), stack.push(nb));
    }
    for (const j of BOARD.jumps[p]!) {
      if (s.goats[j.over] && isEmpty(s, j.to) && !seen.has(j.to)) (seen.add(j.to), stack.push(j.to));
    }
  }
  return seen.size;
}

/** Score from the lions' point of view: higher is better for lions. */
export function evaluate(s: GameState): number {
  if (s.winner === "lion") return WIN - s.plies;
  if (s.winner === "goat") return -WIN + s.plies;
  if (s.winner === "draw") return 0;
  const acts = legalActions(s.turn === "lion" ? s : { ...s, turn: "lion" });
  const movable = new Set<NodeId>();
  let jumps = 0;
  for (const a of acts) {
    if (a.type === "lionJump") jumps++;
    if (a.type === "lionStep" || a.type === "lionJump") movable.add(a.from);
  }
  const trapped = new Set(s.lions).size - movable.size; // lions with no move at all
  return 100 * s.goatsCaptured + 3 * acts.length + 8 * jumps + 2 * lionArea(s) - 70 * trapped;
}

class Timeout extends Error {}

function order(acts: Action[]): Action[] {
  // captures first: they cut the search short most often
  return [...acts].sort((a, b) => Number(b.type === "lionJump") - Number(a.type === "lionJump"));
}

function search(s: GameState, depth: number, alpha: number, beta: number, ctx: { deadline: number; nodes: number }): number {
  if (depth === 0 || s.winner) return evaluate(s);
  if (ctx.deadline && ++ctx.nodes % 512 === 0 && Date.now() > ctx.deadline) throw new Timeout();
  const lions = s.turn === "lion";
  let best = lions ? -Infinity : Infinity;
  for (const a of order(legalActions(s))) {
    const v = search(applyAction(s, a), depth - 1, alpha, beta, ctx);
    if (lions) (best = Math.max(best, v), (alpha = Math.max(alpha, v)));
    else (best = Math.min(best, v), (beta = Math.min(beta, v)));
    if (alpha >= beta) break;
  }
  return best;
}

/**
 * Pick a move for the side to move.
 * Minimax + alpha-beta with iterative deepening. The evaluation rewards captures, mobility,
 * and above all shrinking the lions' reachable area (cages and traps). Among near-equal
 * moves it chooses at random and avoids repeating positions, so games differ and don't loop.
 */
export function chooseAction(s: GameState, difficulty: Difficulty = "medium", opts: AiOptions = {}): Action {
  const rand = opts.rand ?? Math.random;
  const acts = legalActions(s);
  if (acts.length === 0) throw new Error("No legal actions");
  if (acts.length === 1) return acts[0]!;
  const level = LEVELS[difficulty];
  if (level.blunder && rand() < level.blunder) return acts[Math.floor(rand() * acts.length)]!;

  const lions = s.turn === "lion";
  const timeMs = opts.timeMs ?? level.timeMs;
  const deadline = timeMs ? Date.now() + timeMs : 0;
  let root = order(acts);
  let scores: number[] = root.map(() => 0);

  for (let d = 1; d <= level.depth; d++) {
    const ctx = { deadline, nodes: 0 };
    try {
      const next = root.map((a) => search(applyAction(s, a), d - 1, -Infinity, Infinity, ctx));
      scores = next;
      // best-first for the next, deeper pass
      const idx = root.map((_, i) => i).sort((i, j) => (lions ? next[j]! - next[i]! : next[i]! - next[j]!));
      root = idx.map((i) => root[i]!);
      scores = idx.map((i) => next[i]!);
      if (Math.abs(scores[0]!) > WIN / 2) break; // forced result found
    } catch (e) {
      if (e instanceof Timeout) break;
      throw e;
    }
  }

  // discourage repeating positions
  const adj = root.map((a, i) => {
    const seen = opts.history?.get(positionKey(applyAction(s, a))) ?? 0;
    return scores[i]! + (lions ? -25 : 25) * seen;
  });
  const best = lions ? Math.max(...adj) : Math.min(...adj);
  const margin = Math.abs(best) > WIN / 2 ? 0 : level.margin;
  const pool = root.filter((_, i) => (lions ? adj[i]! >= best - margin : adj[i]! <= best + margin));
  return pool[Math.floor(rand() * pool.length)]!;
}
