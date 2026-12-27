"use client";

import { useState, useTransition } from "react";
import { Loader2Icon, PencilIcon, RotateCcwIcon } from "lucide-react";
import { EMPTY_FORM } from "@/app/actions/form-state";
import { setCriterionLevel } from "@/app/actions/reviews";
import { MomentButton, type SeekProps } from "@/components/recruiter/proof";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { CriterionResult } from "@/lib/interview/analysis";
import {
  changedLevel, criterionLabel, HUMAN_LEVELS, LEVEL_LABELS, type CriteriaReview, type CriterionLevel,
} from "@/lib/interview/criteria";
import { cn } from "@/lib/utils";

export type AttemptKey = { sessionId: string; attempt: number };

const LEVEL_STYLES: Record<CriterionLevel, string> = {
  solid: "bg-success/10 text-success",
  satisfactory: "bg-accent text-accent-foreground",
  to_explore: "bg-warning/15 text-warning",
  not_covered: "bg-muted text-muted-foreground",
};

/** One level per criterion. A recruiter can replace it, and the one of the AI stays visible. */
export function CriteriaView({
  attemptKey,
  criteria,
  review,
  ...seek
}: SeekProps & { attemptKey: AttemptKey; criteria: CriterionResult[]; review: CriteriaReview | undefined }) {
  return (
    <section>
      <h3 className="font-semibold">Critères du poste</h3>
      <dl className="mt-1 divide-y">
        {criteria.map((criterion) => {
          const label = criterionLabel(criterion.key);
          const changed = changedLevel(criterion, review);
          return (
            <div key={criterion.key} className="grid gap-1 py-3 sm:grid-cols-[11rem_1fr] sm:gap-4">
              <dt className="font-medium text-muted-foreground">{label}</dt>
              <dd className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Level level={changed ?? criterion.level} />
                  {changed && (
                    <span className="text-xs text-muted-foreground/80">
                      IA : <s>{LEVEL_LABELS[criterion.level]}</s>
                    </span>
                  )}
                  <LevelMenu attemptKey={attemptKey} criterion={criterion} label={label} changed={changed !== null} current={changed ?? criterion.level} />
                </div>
                {criterion.justification && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <span className="leading-relaxed text-muted-foreground">{criterion.justification}</span>
                    {[...new Set(criterion.evidence.map((item) => item.turn_id))]
                      .map((turnId) => seek.momentOf(turnId))
                      .filter((moment): moment is NonNullable<typeof moment> => moment !== null)
                      .map((moment, i, moments) => (
                        <MomentButton
                          key={i}
                          label={label}
                          moment={moment}
                          number={moments.length > 1 ? i + 1 : null}
                          onSeek={seek.onSeek}
                        />
                      ))}
                  </div>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}

const Level = ({ level }: { level: CriterionLevel }) => (
  <Badge className={cn("h-6 px-2.5", LEVEL_STYLES[level])}>{LEVEL_LABELS[level]}</Badge>
);

function LevelMenu({
  attemptKey,
  criterion,
  label,
  current,
  changed,
}: {
  attemptKey: AttemptKey;
  criterion: CriterionResult;
  label: string;
  current: CriterionLevel;
  changed: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  const choose = (level: string) =>
    startTransition(async () => {
      const form = new FormData();
      form.set("session", attemptKey.sessionId);
      form.set("attempt", String(attemptKey.attempt));
      form.set("criterion", criterion.key);
      form.set("level", level);
      const result = await setCriterionLevel(EMPTY_FORM, form);
      setError(result.error);
    });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="ghost" size="xs" disabled={pending} aria-label={`Modifier l’appréciation : ${label}`} className="text-muted-foreground">
            {pending ? <Loader2Icon className="animate-spin" /> : <PencilIcon />} Modifier
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-auto">
          <DropdownMenuRadioGroup value={current} onValueChange={choose}>
            {HUMAN_LEVELS.map((level) => (
              <DropdownMenuRadioItem key={level} value={level}>
                {LEVEL_LABELS[level]}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          {changed && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => choose("")}>
                <RotateCcwIcon /> Revenir à l’appréciation de l’IA
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {error && <span role="alert" className="text-xs text-destructive">{error}</span>}
    </>
  );
}
