"use client";

import Link from "next/link";
import { ArrowRightIcon } from "lucide-react";
import { IncompleteBadge } from "@/components/recruiter/candidates/badges";
import { blockerOf, cardButtonId, panelLinkButtonId, type CardActions } from "@/components/recruiter/candidates/card-menu";
import { InterviewLinkButton } from "@/components/recruiter/candidates/interview-link-button";
import { InterviewLinks } from "@/components/recruiter/candidates/interview-links";
import { MatchPanel } from "@/components/recruiter/candidates/match-panel";
import { StageSelect } from "@/components/recruiter/candidates/stage-select";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { BoardCard } from "@/lib/ats/views";

/** What the recruiter needs to decide without leaving the board. The full record is one click away. */
export function CandidatePanel({ card, actions, onClose }: { card: BoardCard; actions: CardActions; onClose: () => void }) {
  const { applicationId, candidate } = card;
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        className="gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-md"
        onCloseAutoFocus={() => document.getElementById(cardButtonId(applicationId))?.focus()}
      >
        <SheetHeader className="gap-1.5 pr-12">
          <SheetTitle className="display text-2xl leading-tight font-semibold [overflow-wrap:anywhere]">
            {candidate.label}
          </SheetTitle>
          <SheetDescription className="[overflow-wrap:anywhere]">
            {[candidate.email, candidate.phone].filter(Boolean).join(" · ") || "Aucune adresse e-mail"}
          </SheetDescription>
          {!candidate.email && <IncompleteBadge />}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <StageSelect stage={card.stage} onMove={(stage) => actions.onMove(applicationId, stage)} />
            <Button asChild variant="outline">
              <Link href={`/recruiter/candidates/${candidate.id}`} onClick={onClose}>
                Ouvrir la fiche <ArrowRightIcon />
              </Link>
            </Button>
          </div>
        </SheetHeader>
        <Separator />
        <div className="space-y-6 p-4">
          <MatchPanel applicationId={applicationId} candidateId={candidate.id} match={card.match} />
          <Separator />
          <section className="space-y-3">
            <h3 className="text-base font-semibold">Bilan Entretien</h3>
            <InterviewLinks links={card.link ? [card.link] : []} />
            <InterviewLinkButton
              id={panelLinkButtonId(applicationId)}
              blocker={blockerOf(card, actions.job)}
              variant={card.link ? "outline" : "default"}
              onClick={() => actions.onCreateLink(applicationId)}
            />
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}
