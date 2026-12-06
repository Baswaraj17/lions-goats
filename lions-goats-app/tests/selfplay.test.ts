import { describe, expect, it } from "vitest";
import { applyAction, goatsOnBoard, legalActions, newGame } from "../src/app/engine";

// small deterministic RNG so failures are reproducible
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

describe("random self-play invariants", () => {
  it("300 random games terminate and keep the state consistent", () => {
    const results = { lion: 0, goat: 0, draw: 0 };
    for (let g = 0; g < 300; g++) {
      const rand = rng(g + 1);
      let s = newGame();
      let guard = 0;
      while (!s.winner) {
        const acts = legalActions(s);
        expect(acts.length).toBeGreaterThan(0);
        s = applyAction(s, acts[Math.floor(rand() * acts.length)]!);

        expect(goatsOnBoard(s)).toBe(s.config.totalGoats - s.goatsInHand - s.goatsCaptured);
        if (s.plies > 0) expect(s.lions[0]).not.toBe(s.lions[1]);
        expect(s.goats[s.lions[0]]).toBe(false);
        expect(s.goats[s.lions[1]]).toBe(false);
        if (++guard > 5000) throw new Error("game did not terminate");
      }
      results[s.winner as "lion" | "goat" | "draw"]++;
    }
    console.log("random-play results", results);
    expect(results.lion + results.goat + results.draw).toBe(300);
  });
});
