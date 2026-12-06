import { describe, expect, it } from "vitest";
import { applyAction, chooseAction, customState, isLegal, newGame, nodeAt as n } from "../src/app/engine";
import type { Difficulty } from "../src/app/engine";

describe("computer opponent", () => {
  (["easy", "medium", "hard"] as Difficulty[]).forEach((d) =>
    it(`${d}: always returns a legal action`, () => {
      let s = newGame();
      for (let i = 0; i < 12 && !s.winner; i++) {
        const a = chooseAction(s, d, { timeMs: 60 });
        expect(isLegal(s, a)).toBe(true);
        s = applyAction(s, a);
      }
    }),
  );

  it("lions take the winning capture", () => {
    const s = customState({ lions: [n(100, 250), n(400, 350)], goats: [n(175, 250)], goatsCaptured: 11 });
    expect(chooseAction(s, "medium")).toEqual({ type: "lionJump", from: n(100, 250), over: n(175, 250), to: n(250, 250) });
  });

  it("goats find the placement that traps both lions", () => {
    const s = customState({
      lions: [n(100, 50), n(400, 50)],
      goats: [n(250, 50), n(175, 100), n(250, 150)],
      turn: "goat",
      goatsInHand: 3,
    });
    expect(chooseAction(s, "medium")).toEqual({ type: "goatPlace", to: n(325, 100) });
  });
});
