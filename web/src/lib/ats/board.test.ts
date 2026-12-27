import { describe, expect, it } from "vitest";
import {
  applyMoves, dropSaved, finishMove, groupByStage, LEVEL_RECAP, linkBlocker, linkNeedsRenewal, matchesSearch, nearestColumn,
  NO_MOVES, sortCards, startMove,
} from "@/lib/ats/board";
import type { Stage } from "@/lib/ats/stages";
import type { BoardCard, LinkView } from "@/lib/ats/views";
import type { MatchLevel } from "@/lib/db/ats/types";

const card = (id: string, day: number, level: MatchLevel | null, stage: Stage = "to_qualify") =>
  ({
    applicationId: id,
    stage,
    createdAt: `2026-12-${String(day).padStart(2, "0")}T10:00:00.000Z`,
    match: level ? { state: "ready", stale: false, match: { level } } : { state: "no_cv" },
    link: null,
  }) as unknown as BoardCard;

const ids = (cards: BoardCard[]) => cards.map((c) => c.applicationId).join("");
const stageOf = (cards: BoardCard[], id: string) => cards.find((c) => c.applicationId === id)?.stage;

describe("order of the cards", () => {
  const cards = [card("a", 1, "weak"), card("b", 4, null), card("c", 2, "strong"), card("d", 3, "medium"), card("e", 5, "strong")];

  it("sorts by level, then by date, with the unknown levels last", () => {
    expect(ids(sortCards(cards, "matching"))).toBe("ecdab");
  });

  it("sorts by date, newest first, and leaves the source untouched", () => {
    expect(ids(sortCards(cards, "date"))).toBe("ebdca");
    expect(ids(cards)).toBe("abcde");
  });

  it("keeps the five columns, even empty", () => {
    const columns = groupByStage([card("a", 1, null), card("b", 2, null), card("c", 3, null, "rejected")]);
    expect(Object.keys(columns)).toHaveLength(5);
    expect(ids(columns.to_qualify)).toBe("ba");
    expect(ids(columns.rejected)).toBe("c");
    expect(columns.selected).toEqual([]);
  });
});

describe("optimistic moves", () => {
  const cards = [card("a", 1, null), card("b", 2, null)];

  it("shows the move at once and puts the card back when the server refuses it", () => {
    const moves = startMove(NO_MOVES, "a", "selected", 1);
    const shown = applyMoves(cards, moves);
    expect(stageOf(shown, "a")).toBe("selected");
    expect(shown[1]).toBe(cards[1]);
    expect(stageOf(applyMoves(cards, finishMove(moves, "a", 1, false)), "a")).toBe("to_qualify");
  });

  it("ignores the refusal of an earlier move of the same card", () => {
    const moves = startMove(startMove(NO_MOVES, "a", "selected", 1), "a", "rejected", 2);
    expect(stageOf(applyMoves(cards, finishMove(moves, "a", 1, false)), "a")).toBe("rejected");
  });

  it("keeps a saved move until new cards arrive, and a waiting one after that", () => {
    let moves = startMove(startMove(NO_MOVES, "a", "selected", 1), "b", "rejected", 2);
    moves = finishMove(moves, "a", 1, true);
    expect(stageOf(applyMoves(cards, moves), "a")).toBe("selected");
    expect([...dropSaved(moves).keys()]).toEqual(["b"]);
  });
});

describe("nearestColumn", () => {
  const box = (left: number) => ({ left, right: left + 100, top: 50, bottom: 300 });
  const columns = new Map([["a", box(10)], ["b", box(120)]]);

  it("falls back to the closest column beside the board and between two columns", () => {
    expect(nearestColumn({ x: 2, y: 100 }, columns)).toBe("a");
    expect(nearestColumn({ x: 113, y: 100 }, columns)).toBe("a");
    expect(nearestColumn({ x: 118, y: 100 }, columns)).toBe("b");
    expect(nearestColumn({ x: 900, y: 300 }, columns)).toBe("b");
  });

  it("finds nothing above or below the board", () => {
    expect(nearestColumn({ x: 50, y: 40 }, columns)).toBeNull();
    expect(nearestColumn({ x: 50, y: 301 }, columns)).toBeNull();
  });
});

describe("search", () => {
  const candidate = { label: "Inès Garnier", email: "ines.g@exemple.fr" };
  it.each([["ines", true], ["garnier INÈS", true], ["exemple.fr", true], ["", true], ["  ", true], ["morel", false]])(
    "« %s »: %s",
    (search, found) => expect(matchesSearch(candidate, search)).toBe(found),
  );
});

describe("interview links", () => {
  it("does not ask to renew the link of a finished interview", () => {
    const link = { state: "expired", status: "created" } as LinkView;
    expect(linkNeedsRenewal(link)).toBe(true);
    expect(linkNeedsRenewal({ ...link, status: "completed" })).toBe(false);
    expect(linkNeedsRenewal(null)).toBe(false);
  });

  it("explains why a link cannot be created", () => {
    expect(linkBlocker({ email: null, hasJob: true, jobOpen: true })).toBe(
      "Ajoutez l’adresse e-mail du candidat pour générer un lien d’entretien",
    );
    expect(linkBlocker({ email: "a@b.fr", hasJob: false, jobOpen: false })).toMatch(/Rattachez/);
    expect(linkBlocker({ email: "a@b.fr", hasJob: true, jobOpen: false })).toMatch(/Ouvrez/);
    expect(linkBlocker({ email: "a@b.fr", hasJob: true, jobOpen: true })).toBeNull();
  });
});

describe("match recap", () => {
  it("describes the CV without judging the person", () => {
    expect(LEVEL_RECAP.strong).toBe("Le CV couvre l’essentiel du poste.");
    expect(LEVEL_RECAP.medium).toBe("Une partie du poste apparaît dans le CV.");
    expect(LEVEL_RECAP.weak).toBe("Le CV montre peu d’éléments du poste.");
  });
});
