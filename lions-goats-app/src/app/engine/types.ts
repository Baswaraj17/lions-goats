export type NodeId = number;
export type Side = "lion" | "goat";
export type Phase = "placement" | "movement";
export type Winner = Side | "draw" | null;

/** Tunable rules. These are the levers for rebalancing the game. */
export interface GameConfig {
  /** Total goats per game, including the ones pre-placed around the centre. */
  totalGoats: number;
  /** Lions win when they have captured this many goats. */
  capturesToWin: number;
  /** If true, a lion must jump whenever any jump exists. */
  mandatoryCapture: boolean;
  /** Game is a draw after this many plies (one ply = one player's turn). */
  maxPlies: number;
}

export const DEFAULT_CONFIG: GameConfig = {
  totalGoats: 24,
  capturesToWin: 14,
  mandatoryCapture: false,
  maxPlies: 400,
};

export type Action =
  | { type: "lionStep"; from: NodeId; to: NodeId }
  | { type: "lionJump"; from: NodeId; over: NodeId; to: NodeId }
  | { type: "goatPlace"; to: NodeId }
  | { type: "goatMove"; from: NodeId; to: NodeId }
  /** Only legal when the goats have no other action. */
  | { type: "goatPass" };

/** Plain, JSON-serialisable state: safe to send over SignalR or store. */
export interface GameState {
  config: GameConfig;
  /** Positions of the two lions. Equal only at the very start (both on the centre). */
  lions: [NodeId, NodeId];
  /** goats[id] is true when a goat stands on that point. */
  goats: boolean[];
  goatsInHand: number;
  goatsCaptured: number;
  turn: Side;
  winner: Winner;
  plies: number;
}
