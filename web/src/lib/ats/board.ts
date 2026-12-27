// Order and moves of the cards. Pure functions, used by the board and the list.
import { STAGES, type Stage } from "@/lib/ats/stages";
import type { BoardCard, LinkView, MatchView } from "@/lib/ats/views";
import type { MatchLevel } from "@/lib/db/ats/types";

export const LEVEL_LABELS: Record<MatchLevel, string> = { strong: "Fort", medium: "Moyen", weak: "Faible" };

/** One factual sentence under the level. It describes the CV, and leaves the decision to the recruiter. */
export const LEVEL_RECAP: Record<MatchLevel, string> = {
  strong: "Le CV couvre l’essentiel du poste.",
  medium: "Une partie du poste apparaît dans le CV.",
  weak: "Le CV montre peu d’éléments du poste.",
};

export const SORTS = ["matching", "date"] as const;
export type Sort = (typeof SORTS)[number];

const RANK: Record<MatchLevel, number> = { strong: 0, medium: 1, weak: 2 };
const rank = (match: MatchView) => (match.state === "ready" ? RANK[match.match.level] : 3);
const newestFirst = (a: BoardCard, b: BoardCard) => b.createdAt.localeCompare(a.createdAt);

/** « matching »: strongest first, then the cards without a level. Equal levels: newest first. */
export function sortCards(cards: BoardCard[], sort: Sort): BoardCard[] {
  return [...cards].sort((a, b) => (sort === "matching" ? rank(a.match) - rank(b.match) : 0) || newestFirst(a, b));
}

export function groupByStage(cards: BoardCard[]): Record<Stage, BoardCard[]> {
  const columns = Object.fromEntries(STAGES.map((stage) => [stage, []])) as unknown as Record<Stage, BoardCard[]>;
  for (const card of sortCards(cards, "date")) columns[card.stage].push(card);
  return columns;
}

/** The column nearest to a point that is beside the columns or between two. null above or below them. */
export function nearestColumn<Id>(
  { x, y }: { x: number; y: number }, columns: Iterable<[Id, { left: number; right: number; top: number; bottom: number }]>,
): Id | null {
  let nearest: Id | null = null;
  let shortest = Infinity;
  for (const [id, { left, right, top, bottom }] of columns) {
    const distance = Math.max(left - x, x - right, 0);
    if (y < top || y > bottom || distance >= shortest) continue;
    nearest = id;
    shortest = distance;
  }
  return nearest;
}

/** An expired link only matters while the interview is still expected. */
export const linkNeedsRenewal = (link: LinkView | null) => link?.state === "expired" && link.status !== "completed";

/**
 * Moves shown before the server confirms them, by application. Only the latest move of a card counts:
 * the answer to an earlier one changes nothing.
 */
export type Moves = ReadonlyMap<string, { id: number; stage: Stage; saved: boolean }>;

export const NO_MOVES: Moves = new Map();

export const startMove = (moves: Moves, applicationId: string, stage: Stage, id: number): Moves =>
  new Map(moves).set(applicationId, { id, stage, saved: false });

/** Refused: the card goes back where the server has it. */
export function finishMove(moves: Moves, applicationId: string, id: number, ok: boolean): Moves {
  const move = moves.get(applicationId);
  if (move?.id !== id) return moves;
  const next = new Map(moves);
  if (ok) next.set(applicationId, { ...move, saved: true });
  else next.delete(applicationId);
  return next;
}

/** New cards from the server already contain the saved moves. */
export function dropSaved(moves: Moves): Moves {
  if (![...moves.values()].some((move) => move.saved)) return moves;
  return new Map([...moves].filter(([, move]) => !move.saved));
}

/** Unmoved cards keep their identity, so that they are not drawn again. */
export function applyMoves(cards: BoardCard[], moves: Moves): BoardCard[] {
  if (!moves.size) return cards;
  return cards.map((card) => {
    const move = moves.get(card.applicationId);
    return move && move.stage !== card.stage ? { ...card, stage: move.stage } : card;
  });
}

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** By name or e-mail, without accents, each word in any order. */
export function matchesSearch(candidate: { label: string; email: string | null }, search: string): boolean {
  const text = plain(`${candidate.label} ${candidate.email ?? ""}`);
  return plain(search).split(/\s+/).every((word) => text.includes(word));
}

/** Why no interview link can be created, as a sentence for the recruiter, or null. */
export function linkBlocker(input: { email: string | null; hasJob: boolean; jobOpen: boolean }): string | null {
  if (!input.email) return "Ajoutez l’adresse e-mail du candidat pour générer un lien d’entretien";
  if (!input.hasJob) return "Rattachez le candidat à un poste pour générer un lien d’entretien";
  if (!input.jobOpen) return "Ouvrez le poste pour générer un lien d’entretien";
  return null;
}
