"use client";

import { CardBadges } from "@/components/recruiter/candidates/kanban";
import { cardButtonId, CardMenu, type CardActions } from "@/components/recruiter/candidates/card-menu";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { STAGE_LABELS } from "@/lib/ats/stages";
import type { BoardCard } from "@/lib/ats/views";
import { formatShortDate } from "@/lib/format";

/** The same cards as the board, one per line, already sorted. */
export function BoardList({ cards, actions, showJob = false }: { cards: BoardCard[]; actions: CardActions; showJob?: boolean }) {
  return (
    <Card className="py-0">
      <CardContent className="px-2">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Candidat</TableHead>
              {showJob && <TableHead className="hidden md:table-cell">Poste</TableHead>}
              <TableHead className="hidden md:table-cell">Matching</TableHead>
              <TableHead className="hidden sm:table-cell">Étape</TableHead>
              <TableHead className="hidden sm:table-cell">Ajouté le</TableHead>
              <TableHead className="w-10">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {cards.map((card) => (
              <TableRow key={card.applicationId}>
                <TableCell className="max-w-0 whitespace-normal md:w-2/5">
                  <button
                    type="button"
                    id={cardButtonId(card.applicationId)}
                    onClick={() => actions.onOpen(card.applicationId)}
                    className="block max-w-full truncate rounded text-left font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    {card.candidate.label}
                  </button>
                  {card.candidate.email && card.candidate.email !== card.candidate.label && (
                    <span className="block truncate text-xs text-muted-foreground">{card.candidate.email}</span>
                  )}
                  {showJob && (
                    <span className="block truncate text-xs text-muted-foreground md:hidden">{card.jobTitle}</span>
                  )}
                  <span className="block text-xs text-muted-foreground sm:hidden">
                    {STAGE_LABELS[card.stage]} · {formatShortDate(card.createdAt)}
                  </span>
                  <CardBadges card={card} className="mt-1.5 md:hidden" />
                </TableCell>
                {showJob && (
                  <TableCell className="hidden max-w-56 truncate text-muted-foreground md:table-cell">{card.jobTitle}</TableCell>
                )}
                <TableCell className="hidden whitespace-normal md:table-cell">
                  <CardBadges card={card} />
                </TableCell>
                <TableCell className="hidden sm:table-cell">{STAGE_LABELS[card.stage]}</TableCell>
                <TableCell className="hidden text-muted-foreground sm:table-cell">{formatShortDate(card.createdAt)}</TableCell>
                <TableCell>
                  <CardMenu card={card} actions={actions} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
