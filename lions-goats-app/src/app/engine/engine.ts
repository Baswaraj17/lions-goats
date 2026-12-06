import { BOARD } from "./board";
import {
  DEFAULT_CONFIG,
  type Action,
  type GameConfig,
  type GameState,
  type NodeId,
  type Phase,
  type Side,
} from "./types";

// ---------------------------------------------------------------- setup

export function newGame(overrides: Partial<GameConfig> = {}): GameState {
  const config: GameConfig = { ...DEFAULT_CONFIG, ...overrides };
  const goats = BOARD.nodes.map(() => false);
  const ring = BOARD.neighbors[BOARD.center]!;
  for (const id of ring) goats[id] = true;
  return {
    config,
    lions: [BOARD.center, BOARD.center],
    goats,
    goatsInHand: config.totalGoats - ring.length,
    goatsCaptured: 0,
    turn: "lion",
    winner: null,
    plies: 0,
  };
}

export interface CustomPosition {
  lions: [NodeId, NodeId];
  goats: NodeId[];
  turn?: Side;
  goatsInHand?: number;
  goatsCaptured?: number;
  plies?: number;
  config?: Partial<GameConfig>;
}

/** Build an arbitrary position (tests, puzzles, tutorials). Does not check winners. */
export function customState(p: CustomPosition): GameState {
  const goats = BOARD.nodes.map(() => false);
  for (const id of p.goats) goats[id] = true;
  return {
    config: { ...DEFAULT_CONFIG, ...p.config },
    lions: [...p.lions],
    goats,
    goatsInHand: p.goatsInHand ?? 0,
    goatsCaptured: p.goatsCaptured ?? 0,
    turn: p.turn ?? "lion",
    winner: null,
    plies: p.plies ?? 0,
  };
}

// ---------------------------------------------------------------- queries

export function phaseOf(s: GameState): Phase {
  return s.goatsInHand > 0 ? "placement" : "movement";
}

export function isEmpty(s: GameState, id: NodeId): boolean {
  return !s.goats[id] && s.lions[0] !== id && s.lions[1] !== id;
}

export function goatsOnBoard(s: GameState): number {
  return s.goats.reduce((n, g) => n + (g ? 1 : 0), 0);
}

function jumpActionsFrom(s: GameState, from: NodeId): Action[] {
  return BOARD.jumps[from]!
    .filter((j) => s.goats[j.over] && isEmpty(s, j.to))
    .map((j): Action => ({ type: "lionJump", from, over: j.over, to: j.to }));
}

function stepActionsFrom(s: GameState, from: NodeId): Action[] {
  return BOARD.neighbors[from]!
    .filter((to) => isEmpty(s, to))
    .map((to): Action => ({ type: "lionStep", from, to }));
}

function lionActions(s: GameState): Action[] {
  const positions = [...new Set(s.lions)];
  const jumps = positions.flatMap((p) => jumpActionsFrom(s, p));
  if (s.config.mandatoryCapture && jumps.length > 0) return jumps;
  return [...jumps, ...positions.flatMap((p) => stepActionsFrom(s, p))];
}

function goatActions(s: GameState): Action[] {
  let actions: Action[];
  if (phaseOf(s) === "placement") {
    actions = BOARD.nodes
      .filter((n) => isEmpty(s, n.id))
      .map((n): Action => ({ type: "goatPlace", to: n.id }));
  } else {
    actions = [];
    for (const n of BOARD.nodes) {
      if (!s.goats[n.id]) continue;
      for (const to of BOARD.neighbors[n.id]!) {
        if (isEmpty(s, to)) actions.push({ type: "goatMove", from: n.id, to });
      }
    }
  }
  return actions.length > 0 ? actions : [{ type: "goatPass" }];
}

export function legalActions(s: GameState): Action[] {
  if (s.winner) return [];
  return s.turn === "lion" ? lionActions(s) : goatActions(s);
}

function normalise(a: Action): string {
  // fixed key order so the string comparison is reliable
  switch (a.type) {
    case "lionStep": return `${a.type}:${a.from}:${a.to}`;
    case "lionJump": return `${a.type}:${a.from}:${a.over}:${a.to}`;
    case "goatPlace": return `${a.type}:${a.to}`;
    case "goatMove": return `${a.type}:${a.from}:${a.to}`;
    default: return a.type;
  }
}

export function isLegal(s: GameState, a: Action): boolean {
  const key = normalise(a);
  return legalActions(s).some((x) => normalise(x) === key);
}

// ---------------------------------------------------------------- transitions

function clone(s: GameState): GameState {
  return { ...s, config: { ...s.config }, lions: [...s.lions], goats: [...s.goats] };
}

function moveLion(s: GameState, from: NodeId, to: NodeId): void {
  const i = s.lions[0] === from ? 0 : 1;
  s.lions[i] = to;
}

function checkDraw(s: GameState): void {
  if (!s.winner && s.plies >= s.config.maxPlies) s.winner = "draw";
}

function endLionTurn(s: GameState): void {
  s.turn = "goat";
  s.plies++;
  checkDraw(s);
}

function endGoatTurn(s: GameState): void {
  s.turn = "lion";
  s.plies++;
  // lions with no legal move at the start of their turn lose
  if (lionActions(s).length === 0) s.winner = "goat";
  else checkDraw(s);
}

/** Apply a legal action and return the new state. Never mutates the input. Throws if illegal. */
export function applyAction(state: GameState, action: Action): GameState {
  if (!isLegal(state, action)) {
    throw new Error(`Illegal action: ${JSON.stringify(action)}`);
  }
  const s = clone(state);

  switch (action.type) {
    case "lionStep":
      moveLion(s, action.from, action.to);
      endLionTurn(s);
      break;

    case "lionJump":
      moveLion(s, action.from, action.to);
      s.goats[action.over] = false;
      s.goatsCaptured++;
      if (s.goatsCaptured >= s.config.capturesToWin) s.winner = "lion";
      else endLionTurn(s); // one jump per turn
      break;

    case "goatPlace":
      s.goats[action.to] = true;
      s.goatsInHand--;
      endGoatTurn(s);
      break;

    case "goatMove":
      s.goats[action.from] = false;
      s.goats[action.to] = true;
      endGoatTurn(s);
      break;

    case "goatPass":
      endGoatTurn(s);
      break;
  }
  return s;
}
