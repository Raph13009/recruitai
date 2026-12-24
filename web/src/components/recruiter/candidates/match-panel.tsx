"use client";

import { Loader2Icon, RefreshCwIcon } from "lucide-react";
import { refreshMatch } from "@/app/actions/candidates";
import { AddCv } from "@/components/recruiter/candidates/add-cv";
import { MatchBadge } from "@/components/recruiter/candidates/badges";
import { useAction } from "@/components/recruiter/candidates/use-action";
import { Button } from "@/components/ui/button";
import type { MatchView } from "@/lib/ats/views";
import type { CvMatch } from "@/lib/db/ats/types";

/** How the CV fits the job: a level in words, and what it rests on. */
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
    return <p className="text-muted-foreground">Rattachez le candidat à un poste pour comparer son CV à la fiche.</p>;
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
  const { matches, to_check } = match;
  return (
    <>
      {stale && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-warning/10 px-3 py-2">
          <p>Le CV ou la fiche du poste a changé depuis cette comparaison.</p>
          <RefreshButton applicationId={applicationId} label="Actualiser" />
        </div>
      )}
      <div>
        <h4 className="font-medium">Points de correspondance</h4>
        {matches.length ? (
          <ul className="mt-1 divide-y">
            {matches.map((point, i) => (
              <li key={i} className="py-2 [overflow-wrap:anywhere]">
                {point.criterion}
                <p className="mt-0.5 text-muted-foreground">Dans le CV : {point.evidence}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-muted-foreground">Aucun point trouvé dans le CV.</p>
        )}
      </div>
      {to_check.length > 0 && (
        <div>
          <h4 className="font-medium">Points à vérifier</h4>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 marker:text-muted-foreground">
            {to_check.map((point, i) => (
              <li key={i} className="[overflow-wrap:anywhere]">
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
