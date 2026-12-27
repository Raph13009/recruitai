"use client";

import { useState } from "react";
import { Loader2Icon, RefreshCwIcon } from "lucide-react";
import { refreshMatch } from "@/app/actions/candidates";
import { AddCv } from "@/components/recruiter/candidates/add-cv";
import { MatchBadge } from "@/components/recruiter/candidates/badges";
import { useAction } from "@/components/recruiter/candidates/use-action";
import { Button } from "@/components/ui/button";
import { LEVEL_RECAP } from "@/lib/ats/board";
import type { MatchView } from "@/lib/ats/views";
import type { CvMatch } from "@/lib/db/ats/types";
import { cn } from "@/lib/utils";

/** How the CV fits the job: a level, a short recap, then the points behind it. */
export function MatchPanel(props: { applicationId: string; candidateId: string; match: MatchView }) {
  return (
    <section className="min-w-0 space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <h3 className="text-base font-semibold">Matching CV</h3>
        <MatchBadge match={props.match} short />
      </div>
      <MatchBody {...props} />
    </section>
  );
}

function MatchBody({
  applicationId,
  candidateId,
  match,
}: {
  applicationId: string;
  candidateId: string;
  match: MatchView;
}) {
  if (match.state === "ready") return <MatchPoints applicationId={applicationId} {...match} />;
  if (match.state === "no_cv") {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground">Ajoutez le CV du candidat pour le comparer à la fiche du poste.</p>
        <AddCv candidateId={candidateId} />
      </div>
    );
  }
  if (match.state === "no_job") {
    return <p className="text-muted-foreground">Ajoutez le candidat à un poste pour comparer son CV à la fiche.</p>;
  }
  if (match.state === "pending") {
    return (
      <p role="status" className="text-muted-foreground">
        Le CV est comparé à la fiche du poste. Le résultat s’affichera ici.
      </p>
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p>La comparaison n’a pas pu être faite.</p>
      <RefreshButton applicationId={applicationId} label="Réessayer" />
    </div>
  );
}

function MatchPoints({ applicationId, match, stale }: { applicationId: string; match: CvMatch; stale: boolean }) {
  const { matches, to_check, level } = match;
  const [open, setOpen] = useState<number | null>(null);
  const evidence = open === null ? null : matches[open]?.evidence;
  return (
    <>
      {stale && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-warning/10 px-3 py-2">
          <p>Le CV ou la fiche du poste a changé depuis cette comparaison.</p>
          <RefreshButton applicationId={applicationId} label="Actualiser" />
        </div>
      )}
      <p>{LEVEL_RECAP[level]}</p>
      <div>
        <h4 className="font-medium">Correspondances</h4>
        {matches.length ? (
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {matches.map((point, i) => (
              <li key={i}>
                <button
                  type="button"
                  aria-expanded={open === i}
                  onClick={() => setOpen(open === i ? null : i)}
                  className={cn(
                    "rounded-full bg-accent px-2.5 py-1 text-left text-xs font-medium text-accent-foreground ring-1 ring-inset ring-primary/15",
                    open === i && "ring-primary/40",
                  )}
                >
                  {point.criterion}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-muted-foreground">Aucun point trouvé dans le CV.</p>
        )}
        {evidence && (
          <p className="mt-2 rounded-lg bg-muted px-3 py-2 text-muted-foreground [overflow-wrap:anywhere]">
            Dans le CV : {evidence}
          </p>
        )}
      </div>
      {to_check.length > 0 && (
        <div>
          <h4 className="font-medium">À vérifier</h4>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {to_check.map((point, i) => (
              <li
                key={i}
                className="rounded-full bg-warning/10 px-2.5 py-1 text-xs font-medium text-foreground [overflow-wrap:anywhere]"
              >
                {point}
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-xs leading-relaxed text-muted-foreground">
        Aide générée par une IA à partir du CV et de la fiche du poste, à vérifier. La décision revient à une personne.
      </p>
    </>
  );
}

function RefreshButton({ applicationId, label }: { applicationId: string; label: string }) {
  const [run, pending] = useAction();
  return (
    <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => run(() => refreshMatch(applicationId))}>
      {pending ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />} {label}
    </Button>
  );
}
