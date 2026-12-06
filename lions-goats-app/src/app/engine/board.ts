import type { NodeId } from "./types";

export interface BoardNode {
  id: NodeId;
  x: number;
  y: number;
}

export interface Jump {
  over: NodeId;
  to: NodeId;
}

export interface Board {
  nodes: BoardNode[];
  neighbors: NodeId[][];
  /** jumps[from] = every straight two-step jump available from that point. */
  jumps: Jump[][];
  center: NodeId;
}

type Segment = [number, number, number, number];

// Point coordinates (SVG space). Ids are the index in this list, so they no
// longer depend on the order of <circle> elements in HTML.
const GRID_X = [100, 175, 250, 325, 400];
const GRID_Y = [150, 200, 250, 300, 350];

const POINTS: Array<[number, number]> = [
  // top triangle
  [100, 50], [250, 50], [400, 50], [175, 100], [250, 100], [325, 100],
  // 5x5 grid, row by row
  ...GRID_Y.flatMap((y) => GRID_X.map((x): [number, number] => [x, y])),
  // bottom triangle
  [175, 400], [250, 400], [325, 400], [100, 450], [250, 450], [400, 450],
];

// Every drawn line. Adjacency = consecutive points along a line.
const SEGMENTS: Segment[] = [
  // grid rows and columns
  ...GRID_Y.map((y): Segment => [100, y, 400, y]),
  ...GRID_X.map((x): Segment => [x, 150, x, 350]),
  // square diagonals
  [100, 150, 400, 350], [400, 150, 100, 350],
  // diamond
  [250, 150, 400, 250], [400, 250, 250, 350], [250, 350, 100, 250], [100, 250, 250, 150],
  // top triangle
  [100, 50, 400, 50], [250, 150, 100, 50], [250, 150, 400, 50], [250, 150, 250, 50], [175, 100, 325, 100],
  // bottom triangle
  [100, 450, 400, 450], [250, 350, 100, 450], [250, 350, 400, 450], [250, 350, 250, 450], [175, 400, 325, 400],
];

const EPS = 0.5;

function onSegment(s: Segment, px: number, py: number): boolean {
  const [x1, y1, x2, y2] = s;
  const cross = (x2 - x1) * (py - y1) - (y2 - y1) * (px - x1);
  if (Math.abs(cross) > EPS) return false;
  const dot = (px - x1) * (x2 - x1) + (py - y1) * (y2 - y1);
  const len2 = (x2 - x1) ** 2 + (y2 - y1) ** 2;
  return dot >= -EPS && dot <= len2 + EPS;
}

function buildBoard(): Board {
  const nodes: BoardNode[] = POINTS.map(([x, y], id) => ({ id, x, y }));
  const sets: Set<NodeId>[] = nodes.map(() => new Set());

  for (const seg of SEGMENTS) {
    const along = nodes
      .filter((n) => onSegment(seg, n.x, n.y))
      .sort(
        (a, b) =>
          Math.hypot(a.x - seg[0], a.y - seg[1]) - Math.hypot(b.x - seg[0], b.y - seg[1]),
      );
    for (let i = 0; i < along.length - 1; i++) {
      const a = along[i]!.id;
      const b = along[i + 1]!.id;
      sets[a]!.add(b);
      sets[b]!.add(a);
    }
  }
  const neighbors = sets.map((s) => [...s].sort((a, b) => a - b));

  const isMid = (a: NodeId, m: NodeId, c: NodeId) => {
    const A = nodes[a]!, M = nodes[m]!, C = nodes[c]!;
    return Math.abs(M.x - (A.x + C.x) / 2) < EPS && Math.abs(M.y - (A.y + C.y) / 2) < EPS;
  };
  const jumps: Jump[][] = nodes.map((from) => {
    const list: Jump[] = [];
    for (const over of neighbors[from.id]!) {
      for (const to of neighbors[over]!) {
        if (to !== from.id && isMid(from.id, over, to)) list.push({ over, to });
      }
    }
    return list;
  });

  const center = nodes.find((n) => n.x === 250 && n.y === 250)!.id;
  return { nodes, neighbors, jumps, center };
}

export const BOARD: Board = buildBoard();

/** Look up a point id by its SVG coordinates. Throws if no such point. */
export function nodeAt(x: number, y: number): NodeId {
  const n = BOARD.nodes.find((p) => p.x === x && p.y === y);
  if (!n) throw new Error(`No point at (${x}, ${y})`);
  return n.id;
}
