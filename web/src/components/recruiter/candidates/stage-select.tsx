"use client";

import { useId, useOptimistic, useTransition } from "react";
import { moveApplication } from "@/app/actions/candidates";
import { reportError, settle } from "@/components/recruiter/candidates/use-action";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { STAGE_LABELS, STAGES, type Stage } from "@/lib/ats/stages";

export function StageSelect({ stage, onMove }: { stage: Stage; onMove: (stage: Stage) => void }) {
  const id = useId();
  return (
    <div className="flex items-center gap-2">
      <Label htmlFor={id} className="text-muted-foreground">
        Étape
      </Label>
      <NativeSelect id={id} value={stage} onChange={(event) => onMove(event.target.value as Stage)}>
        {STAGES.map((value) => (
          <NativeSelectOption key={value} value={value}>
            {STAGE_LABELS[value]}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
}

/** The same menu, on the candidate page. */
export function ApplicationStage({ applicationId, stage }: { applicationId: string; stage: Stage }) {
  const [shown, setShown] = useOptimistic(stage);
  const [, startTransition] = useTransition();
  return (
    <StageSelect
      stage={shown}
      onMove={(next) =>
        startTransition(async () => {
          setShown(next);
          const result = await settle(moveApplication(applicationId, next));
          if (!result.ok) reportError(result);
        })
      }
    />
  );
}
