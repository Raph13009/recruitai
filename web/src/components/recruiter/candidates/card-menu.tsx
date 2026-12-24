"use client";

import { memo } from "react";
import Link from "next/link";
import { EllipsisVerticalIcon, LinkIcon, UserIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { linkBlocker } from "@/lib/ats/board";
import { STAGE_LABELS, STAGES, type Stage } from "@/lib/ats/stages";
import type { BoardCard } from "@/lib/ats/views";
import { cn } from "@/lib/utils";

export interface CardActions {
  /** null for the spontaneous applications. */
  job: { open: boolean } | null;
  onOpen: (applicationId: string) => void;
  onMove: (applicationId: string, stage: Stage) => void;
  onCreateLink: (applicationId: string) => void;
}

/** The button that opens a card. A moved card is drawn again elsewhere, and gets the focus back by this id. */
export const cardButtonId = (applicationId: string) => `candidat-${applicationId}`;
/** « Créer un lien » of the panel. */
export const panelLinkButtonId = (applicationId: string) => `lien-${applicationId}`;

export const blockerOf = (card: BoardCard, job: CardActions["job"]) =>
  linkBlocker({ email: card.candidate.email, hasJob: job !== null, jobOpen: Boolean(job?.open) });

export const CardMenu = memo(function CardMenu({
  card,
  actions,
  className,
}: {
  card: BoardCard;
  actions: CardActions;
  className?: string;
}) {
  const { applicationId, candidate, stage } = card;
  const blocker = blockerOf(card, actions.job);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={`Déplacer vers… et autres actions pour ${candidate.label}`}
          className={cn("text-muted-foreground pointer-coarse:size-10", className)}
        >
          <EllipsisVerticalIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-64 pointer-coarse:[&_[role^=menuitem]]:py-2.5"
        onCloseAutoFocus={(event) => {
          const button = document.getElementById(cardButtonId(applicationId));
          // A dialog opened from the menu keeps the focus.
          if (!button || document.querySelector("[role=dialog]")) return;
          event.preventDefault();
          button.focus();
        }}
      >
        <DropdownMenuItem asChild>
          <Link href={`/recruiter/candidates/${candidate.id}`}>
            <UserIcon /> Ouvrir la fiche
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem
          // Not `disabled`: the keyboard would skip the item, and its reason with it.
          aria-disabled={blocker !== null}
          className={cn("items-start", blocker && "cursor-not-allowed")}
          onSelect={(event) => {
            if (blocker) event.preventDefault();
            else actions.onCreateLink(applicationId);
          }}
        >
          <LinkIcon className={cn("mt-0.5", blocker && "opacity-50")} />
          <span>
            <span className={cn(blocker && "opacity-60")}>Créer un lien d’entretien IA</span>
            {blocker && <span className="block text-xs text-muted-foreground">{blocker}</span>}
          </span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Déplacer vers…</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={stage}
          onValueChange={(next) => next !== stage && actions.onMove(applicationId, next as Stage)}
        >
          {STAGES.map((value) => (
            <DropdownMenuRadioItem key={value} value={value}>
              {STAGE_LABELS[value]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
});
