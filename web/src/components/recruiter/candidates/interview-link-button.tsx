"use client";

import { useId, useState } from "react";
import dynamic from "next/dynamic";
import { LinkIcon } from "lucide-react";
import type { LinkTarget } from "@/components/recruiter/candidates/interview-link-dialog";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** Loaded when it is first opened. */
export const InterviewLinkDialog = dynamic(
  () => import("@/components/recruiter/candidates/interview-link-dialog").then((m) => m.InterviewLinkDialog),
  { ssr: false },
);

/**
 * « Créer un lien d’entretien IA ». When a link cannot be created, the button stays focusable and says why:
 * a real `disabled` would hide the reason from the keyboard and from touch screens.
 */
export function InterviewLinkButton({
  id,
  blocker,
  onClick,
  variant = "default",
}: {
  id?: string;
  blocker: string | null;
  onClick: () => void;
  variant?: React.ComponentProps<typeof Button>["variant"];
}) {
  const [open, setOpen] = useState(false);
  const content = (
    <>
      <LinkIcon /> Créer un lien d’entretien IA
    </>
  );
  if (!blocker) {
    return (
      <Button id={id} type="button" variant={variant} onClick={onClick}>
        {content}
      </Button>
    );
  }
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="secondary"
          aria-disabled
          className="cursor-not-allowed text-muted-foreground"
          onClick={(event) => {
            // The tooltip closes on click by default. Here a tap is the only way to read it.
            event.preventDefault();
            setOpen(true);
          }}
        >
          {content}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{blocker}</TooltipContent>
    </Tooltip>
  );
}

/** The button with its dialog, for the candidate page. */
export function CreateInterviewLink({
  target,
  blocker,
  variant,
}: {
  target: LinkTarget;
  blocker: string | null;
  variant?: React.ComponentProps<typeof Button>["variant"];
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <>
      <InterviewLinkButton id={id} blocker={blocker} variant={variant} onClick={() => setOpen(true)} />
      {open && <InterviewLinkDialog target={target} openerId={id} onClose={() => setOpen(false)} />}
    </>
  );
}
