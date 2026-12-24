"use client";

import { memo, useMemo, useState } from "react";
import {
  DndContext, DragOverlay, KeyboardSensor, MouseSensor, pointerWithin, rectIntersection, TouchSensor, useDraggable,
  useDroppable, useSensor, useSensors, type Announcements, type CollisionDetection, type DragEndEvent,
  type KeyboardCoordinateGetter,
} from "@dnd-kit/core";
import { ExpiredLinkBadge, IncompleteBadge, MatchBadge } from "@/components/recruiter/candidates/badges";
import { cardButtonId, CardMenu, type CardActions } from "@/components/recruiter/candidates/card-menu";
import { groupByStage, linkNeedsRenewal, nearestColumn } from "@/lib/ats/board";
import { STAGE_LABELS, STAGES, type Stage } from "@/lib/ats/stages";
import type { BoardCard } from "@/lib/ats/views";
import { formatShortDate } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * The column under the pointer, or the nearest one beside the board and between two columns. The keyboard has no
 * pointer: the column that the card covers.
 */
const columnUnder: CollisionDetection = (args) => {
  if (!args.pointerCoordinates) return rectIntersection(args);
  const under = pointerWithin(args);
  if (under.length) return under;
  const nearest = nearestColumn(args.pointerCoordinates, args.droppableRects);
  return nearest === null ? [] : [{ id: nearest }];
};

/** The left and right arrows go from column to column. */
const byColumn: KeyboardCoordinateGetter = (event, { currentCoordinates, context }) => {
  const step = event.code === "ArrowRight" ? 1 : event.code === "ArrowLeft" ? -1 : 0;
  if (!step) return undefined;
  event.preventDefault();
  const from = (context.over?.id ?? context.active?.data.current?.stage) as Stage;
  const column = context.droppableRects.get(STAGES[STAGES.indexOf(from) + step]);
  if (!column || !context.collisionRect) return undefined;
  return { x: column.left + (column.width - context.collisionRect.width) / 2, y: currentCoordinates.y };
};

const INSTRUCTIONS = {
  draggable:
    "Entrée ouvre le candidat. Espace prend la carte, les flèches gauche et droite changent de colonne, Espace la dépose et Échap annule.",
};

const BOARD_ID = "candidats-colonnes";
/** Moving the page during a drag would take the columns away from under the finger. */
const ONLY_THE_BOARD = { canScroll: (element: Element) => element.id === BOARD_ID };

export function Kanban({ cards, actions }: { cards: BoardCard[]; actions: CardActions }) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const columns = useMemo(() => groupByStage(cards), [cards]);
  const active = activeId ? cards.find((card) => card.applicationId === activeId) : undefined;
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // A short press first, so that a finger can still scroll the board.
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: byColumn,
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter"] },
    }),
  );

  const announcements = useMemo((): Announcements => {
    const name = (id: string | number) =>
      cards.find((card) => card.applicationId === id)?.candidate.label ?? "Le candidat";
    const column = (id: string | number) => `« ${STAGE_LABELS[id as Stage]} »`;
    return {
      onDragStart: ({ active }) => `${name(active.id)} : carte prise.`,
      onDragOver: ({ active, over }) => (over ? `${name(active.id)} est au-dessus de ${column(over.id)}.` : undefined),
      // A move is announced by the board, like the ones made from the menu.
      onDragEnd: ({ active, over }) =>
        over && over.id !== active.data.current?.stage ? undefined : `${name(active.id)} n’a pas été déplacé.`,
      onDragCancel: ({ active }) => `Déplacement annulé. ${name(active.id)} n’a pas été déplacé.`,
    };
  }, [cards]);

  function drop({ active, over }: DragEndEvent) {
    setActiveId(null);
    if (over && over.id !== active.data.current?.stage) actions.onMove(String(active.id), over.id as Stage);
  }

  return (
    <DndContext
      id="candidats"
      sensors={sensors}
      collisionDetection={columnUnder}
      autoScroll={ONLY_THE_BOARD}
      accessibility={{ announcements, screenReaderInstructions: INSTRUCTIONS }}
      onDragStart={({ active }) => setActiveId(String(active.id))}
      onDragEnd={drop}
      onDragCancel={() => setActiveId(null)}
    >
      <div
        id={BOARD_ID}
        className={cn(
          "relative -mx-4 grid auto-cols-[15rem] grid-flow-col gap-2.5 overflow-x-auto px-4 pb-2 xl:mx-0 xl:auto-cols-[minmax(0,1fr)] xl:px-0",
          // Snapping would fight with the scrolling of a drag.
          !activeId && "snap-x snap-mandatory scroll-px-4 xl:snap-none",
        )}
      >
        {STAGES.map((stage) => (
          <Column key={stage} stage={stage} cards={columns[stage]} actions={actions} />
        ))}
      </div>
      <DragOverlay dropAnimation={null}>
        {active && (
          <div className="cursor-grabbing rounded-lg bg-card p-3 text-sm shadow-lg ring-2 ring-primary">
            <p className="pr-6 font-semibold [overflow-wrap:anywhere]">{active.candidate.label}</p>
            <CardFacts card={active} />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

function Column({ stage, cards, actions }: { stage: Stage; cards: BoardCard[]; actions: CardActions }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  return (
    <section
      ref={setNodeRef}
      aria-labelledby={`etape-${stage}`}
      className={cn(
        "flex min-h-56 min-w-0 snap-start flex-col rounded-xl bg-secondary/70 transition-colors",
        isOver && "bg-accent ring-2 ring-primary ring-inset",
      )}
    >
      <h3 id={`etape-${stage}`} className="flex items-baseline justify-between gap-2 px-3 pt-3 pb-2 text-sm font-semibold">
        {STAGE_LABELS[stage]}
        <span className="font-medium text-muted-foreground tabular-nums">
          {cards.length}
          <span className="sr-only"> candidat{cards.length > 1 ? "s" : ""}</span>
        </span>
      </h3>
      <ul className="flex max-h-[70dvh] flex-1 flex-col gap-2 overflow-y-auto px-2 pt-0.5 pb-2">
        {cards.map((card) => (
          <Card key={card.applicationId} card={card} actions={actions} />
        ))}
      </ul>
    </section>
  );
}

const Card = memo(function Card({ card, actions }: { card: BoardCard; actions: CardActions }) {
  const { applicationId, candidate, stage } = card;
  const { setNodeRef, setActivatorNodeRef, listeners, attributes, isDragging } = useDraggable({
    id: applicationId,
    data: { stage },
    attributes: { roleDescription: "carte déplaçable" },
  });
  return (
    <li ref={setNodeRef} className={cn("relative", isDragging && "opacity-40")}>
      <div
        {...listeners}
        className="relative cursor-grab touch-manipulation rounded-lg bg-card p-3 text-sm ring-1 ring-border transition-shadow select-none [-webkit-touch-callout:none] hover:ring-primary/50 has-focus-visible:ring-3 has-focus-visible:ring-ring/60"
      >
        <button
          type="button"
          id={cardButtonId(applicationId)}
          ref={setActivatorNodeRef}
          {...attributes}
          onClick={() => actions.onOpen(applicationId)}
          // Space moves the card: it must not open it as well when the key goes up.
          onKeyUp={(event) => event.code === "Space" && event.preventDefault()}
          className="block w-full cursor-[inherit] pr-6 text-left font-semibold outline-none [overflow-wrap:anywhere] after:absolute after:inset-0"
        >
          {candidate.label}
        </button>
        <CardFacts card={card} />
      </div>
      <CardMenu card={card} actions={actions} className="absolute top-1.5 right-1.5" />
    </li>
  );
});

/** Drawn again only when the card changes, not at each step of a drag. */
const CardFacts = memo(function CardFacts({ card }: { card: BoardCard }) {
  return (
    <>
      <p className="mt-0.5 text-xs text-muted-foreground">Ajouté le {formatShortDate(card.createdAt)}</p>
      <CardBadges card={card} className="mt-2 empty:hidden" />
    </>
  );
});

export function CardBadges({ card, className }: { card: BoardCard; className?: string }) {
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)}>
      <MatchBadge match={card.match} />
      {linkNeedsRenewal(card.link) && <ExpiredLinkBadge />}
      {!card.candidate.email && <IncompleteBadge />}
    </div>
  );
}
