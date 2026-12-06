import { describe, expect, it } from "vitest";
import {
  BOARD, applyAction, customState, goatsOnBoard, isLegal, legalActions, newGame, nodeAt, phaseOf,
} from "../src/app/engine";
import type { Action } from "../src/app/engine";

const n = nodeAt;

describe("setup", () => {
  it("starts with lions on centre, 8 goats around them, 16 in hand, lions to move", () => {
    const s = newGame();
    expect(s.lions).toEqual([BOARD.center, BOARD.center]);
    expect(goatsOnBoard(s)).toBe(8);
    expect(s.goatsInHand).toBe(16);
    expect(s.turn).toBe("lion");
    expect(phaseOf(s)).toBe("placement");
  });

  it("first lion move splits the stack and lions never share a point afterwards", () => {
    const s = newGame();
    const jump = legalActions(s).find((a) => a.type === "lionJump")!;
    const next = applyAction(s, jump);
    expect(next.lions[0]).not.toBe(next.lions[1]);
  });
});

describe("lion movement", () => {
  it("each lion jumps only once per turn (no chains), even if another jump is available", () => {
    const s = customState({
      lions: [n(100, 250), n(100, 150)],
      goats: [n(175, 250), n(325, 250)],
      goatsInHand: 5,
      plies: 2,
    });
    const next = applyAction(s, { type: "lionJump", from: n(100, 250), over: n(175, 250), to: n(250, 250) });
    expect(next.turn).toBe("goat");
    expect(next.goatsCaptured).toBe(1);
    expect(next.goats[n(325, 250)]).toBe(true);
  });

  it("captures are optional: a step is offered alongside a jump", () => {
    const s = customState({ lions: [n(100, 250), n(400, 350)], goats: [n(175, 250)] });
    const acts = legalActions(s);
    expect(acts).toContainEqual({ type: "lionJump", from: n(100, 250), over: n(175, 250), to: n(250, 250) });
    expect(acts.some((a) => a.type === "lionStep" && a.from === n(100, 250))).toBe(true);
  });

  it("cannot jump an empty point, another lion, or land on an occupied point", () => {
    const s = customState({
      lions: [n(100, 250), n(175, 250)],
      goats: [n(100, 200), n(100, 150)],
    });
    expect(isLegal(s, { type: "lionJump", from: n(100, 250), over: n(175, 250), to: n(250, 250) })).toBe(false); // over a lion
    expect(isLegal(s, { type: "lionJump", from: n(100, 250), over: n(100, 200), to: n(100, 150) })).toBe(false); // landing on goat
    expect(isLegal(s, { type: "lionStep", from: n(100, 250), to: n(175, 250) })).toBe(false); // onto lion
  });

  it("a jump removes the goat and counts the capture", () => {
    const s = customState({ lions: [n(100, 250), n(400, 350)], goats: [n(175, 250)], goatsInHand: 3 });
    const next = applyAction(s, { type: "lionJump", from: n(100, 250), over: n(175, 250), to: n(250, 250) });
    expect(next.goats[n(175, 250)]).toBe(false);
    expect(next.goatsCaptured).toBe(1);
    expect(next.lions).toContain(n(250, 250));
    expect(next.turn).toBe("goat");
  });

  it("can jump from the triangle through the apex into the square", () => {
    const s = customState({ lions: [n(175, 100), n(400, 350)], goats: [n(250, 150)] });
    expect(isLegal(s, { type: "lionJump", from: n(175, 100), over: n(250, 150), to: n(325, 200) })).toBe(true);
  });
});

describe("mandatoryCapture option", () => {
  it("offers only jumps when one exists", () => {
    const s = customState({
      lions: [n(100, 250), n(250, 50)],
      goats: [n(175, 250)],
      config: { mandatoryCapture: true },
    });
    const acts = legalActions(s);
    expect(acts.length).toBeGreaterThan(0);
    expect(acts.every((a) => a.type === "lionJump")).toBe(true);
  });

});

describe("goats", () => {
  it("place during the placement phase, then move once none are in hand", () => {
    let s = customState({ lions: [n(250, 50), n(250, 450)], goats: [n(250, 250)], turn: "goat", goatsInHand: 1 });
    expect(phaseOf(s)).toBe("placement");
    s = applyAction(s, { type: "goatPlace", to: n(100, 150) });
    expect(s.goatsInHand).toBe(0);
    expect(phaseOf(s)).toBe("movement");
    s = applyAction(s, { type: "lionStep", from: n(250, 50), to: n(250, 100) });
    const acts = legalActions(s);
    expect(acts.every((a) => a.type === "goatMove")).toBe(true);
    expect(acts.length).toBeGreaterThan(0);
  });

  it("cannot place on an occupied point", () => {
    const s = customState({ lions: [n(250, 50), n(250, 450)], goats: [n(250, 250)], turn: "goat", goatsInHand: 2 });
    expect(isLegal(s, { type: "goatPlace", to: n(250, 250) })).toBe(false);
    expect(isLegal(s, { type: "goatPlace", to: n(250, 50) })).toBe(false);
  });

  it("goats cannot jump", () => {
    const s = customState({ lions: [n(250, 50), n(250, 450)], goats: [n(100, 250)], turn: "goat" });
    expect(isLegal(s, { type: "goatMove", from: n(100, 250), to: n(250, 250) })).toBe(false);
  });

  it("passes only when no goat can act, and play continues", () => {
    // goat boxed into the corner by the two lions
    const s = customState({ lions: [n(250, 50), n(175, 100)], goats: [n(100, 50)], turn: "goat" });
    expect(legalActions(s)).toEqual([{ type: "goatPass" }]);
    const next = applyAction(s, { type: "goatPass" });
    expect(next.turn).toBe("lion");
    expect(next.winner).toBeNull();
  });
});

describe("winning", () => {
  it("lions win on the 12th capture", () => {
    const s = customState({
      lions: [n(100, 250), n(400, 350)],
      goats: [n(175, 250), n(325, 250)],
      goatsCaptured: 11,
      goatsInHand: 4,
    });
    const next = applyAction(s, { type: "lionJump", from: n(100, 250), over: n(175, 250), to: n(250, 250) });
    expect(next.winner).toBe("lion");
    expect(legalActions(next)).toEqual([]);
  });

  it("goats win when a goat move leaves both lions with no legal move", () => {
    const s = customState({
      lions: [n(100, 50), n(400, 50)],
      goats: [n(250, 50), n(175, 100), n(250, 150), n(250, 100)],
      turn: "goat",
    });
    const next = applyAction(s, { type: "goatMove", from: n(250, 100), to: n(325, 100) });
    expect(next.winner).toBe("goat");
  });

  it("goats win when a placement traps both lions", () => {
    const s = customState({
      lions: [n(100, 50), n(400, 50)],
      goats: [n(250, 50), n(175, 100), n(250, 150)],
      turn: "goat",
      goatsInHand: 1,
    });
    const next = applyAction(s, { type: "goatPlace", to: n(325, 100) });
    expect(next.winner).toBe("goat");
  });

  it("no actions are legal after the game ends", () => {
    const s = customState({ lions: [n(100, 250), n(400, 350)], goats: [n(175, 250)], goatsCaptured: 11 });
    const over = applyAction(s, { type: "lionJump", from: n(100, 250), over: n(175, 250), to: n(250, 250) });
    expect(() => applyAction(over, { type: "goatPass" })).toThrow();
  });

  it("draws at maxPlies", () => {
    let s = newGame({ maxPlies: 2 });
    s = applyAction(s, legalActions(s).find((a) => a.type === "lionStep") ?? legalActions(s)[0]!);
    s = applyAction(s, legalActions(s)[0]!);
    expect(s.winner).toBe("draw");
  });
});

describe("integrity", () => {
  it("applyAction never mutates its input", () => {
    const s = newGame();
    const snapshot = JSON.stringify(s);
    applyAction(s, legalActions(s)[0]!);
    expect(JSON.stringify(s)).toBe(snapshot);
  });

  it("rejects illegal actions", () => {
    const s = newGame();
    expect(() => applyAction(s, { type: "goatPlace", to: 0 })).toThrow(/Illegal/);
  });

  it("state survives a JSON round trip (SignalR-ready)", () => {
    const s = newGame();
    const copy = JSON.parse(JSON.stringify(s));
    expect(legalActions(copy)).toEqual(legalActions(s));
  });
});
