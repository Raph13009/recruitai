import { CircleAlertIcon, Loader2Icon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { LEVEL_LABELS } from "@/lib/ats/board";
import type { LinkState } from "@/lib/ats/stages";
import type { MatchView } from "@/lib/ats/views";
import type { MatchLevel } from "@/lib/db/ats/types";
import { cn } from "@/lib/utils";

// Long badges wrap in a narrow column.
const WRAP = "h-auto min-h-5 shrink whitespace-normal text-left";

const LEVEL_STYLES: Record<MatchLevel, string> = {
  strong: "bg-primary text-primary-foreground",
  medium: "bg-accent text-accent-foreground ring-1 ring-inset ring-primary/20",
  weak: "bg-secondary text-secondary-foreground",
};

/** Nothing for a spontaneous application: there is no job to compare with. `short`: under a « Matching » title. */
export function MatchBadge({
  match,
  short = false,
  compact = false,
}: {
  match: MatchView;
  short?: boolean;
  compact?: boolean;
}) {
  if (match.state === "no_job") return null;
  if (match.state === "ready") {
    const { level } = match.match;
    return (
      <Badge className={LEVEL_STYLES[level]}>
        {!short && "Matching "}
        {LEVEL_LABELS[level]}
      </Badge>
    );
  }
  return (
    <Badge className={cn(WRAP, "bg-muted text-muted-foreground")}>
      {match.state === "pending" && <Loader2Icon className="animate-spin motion-reduce:animate-none" />}
      {match.state === "no_cv" && (compact ? "Sans CV" : "Sans CV — Matching indisponible")}
      {match.state === "pending" && (compact ? "Matching…" : "Matching en cours…")}
      {match.state === "failed" && "Matching indisponible"}
    </Badge>
  );
}

/** A record without an e-mail. */
export function IncompleteBadge() {
  return (
    <Badge className="bg-warning/15 text-warning">
      <CircleAlertIcon /> À compléter
    </Badge>
  );
}

export function ExpiredLinkBadge() {
  return <Badge variant="destructive">Lien expiré</Badge>;
}

const LINK_LABELS: Record<LinkState, string> = {
  active: "Actif", expired: "Expiré", revoked: "Désactivé", used: "Utilisé",
};
const LINK_STYLES: Record<LinkState, string> = {
  active: "bg-accent text-accent-foreground",
  expired: "bg-destructive/10 text-destructive",
  revoked: "bg-secondary text-secondary-foreground",
  used: "bg-muted text-muted-foreground",
};

export function LinkStateBadge({ state }: { state: LinkState }) {
  return <Badge className={LINK_STYLES[state]}>{LINK_LABELS[state]}</Badge>;
}
