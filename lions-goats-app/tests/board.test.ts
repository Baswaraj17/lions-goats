import { describe, expect, it } from "vitest";
import { BOARD, nodeAt } from "../src/app/engine";

describe("board", () => {
  it("has 37 points", () => {
    expect(BOARD.nodes).toHaveLength(37);
  });

  it("centre has 8 neighbours", () => {
    expect(BOARD.neighbors[BOARD.center]).toHaveLength(8);
  });

  it("adjacency is symmetric", () => {
    BOARD.neighbors.forEach((list, a) =>
      list.forEach((b) => expect(BOARD.neighbors[b]).toContain(a)),
    );
  });

  it("jumps are symmetric and run over a neighbour", () => {
    BOARD.jumps.forEach((list, from) =>
      list.forEach(({ over, to }) => {
        expect(BOARD.neighbors[from]).toContain(over);
        expect(BOARD.neighbors[over]).toContain(to);
        expect(BOARD.jumps[to]).toContainEqual({ over, to: from });
      }),
    );
  });

  it("triangle apex diagonals are continuous (jump from triangle through apex into square)", () => {
    const j = BOARD.jumps[nodeAt(175, 100)]!;
    expect(j).toContainEqual({ over: nodeAt(250, 150), to: nodeAt(325, 200) });
  });

  it("corner of top triangle has exactly two neighbours", () => {
    expect(BOARD.neighbors[nodeAt(100, 50)]).toEqual(
      [nodeAt(250, 50), nodeAt(175, 100)].sort((a, b) => a - b),
    );
  });
});
