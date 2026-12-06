"use client";

import { ArrowRightIcon, BotIcon, ClockIcon, ScaleIcon, ShieldCheckIcon } from "lucide-react";
import { AgencyBrandHeader } from "@/components/interview/agency-brand-header";
import { Button } from "@/components/ui/button";
import type { CandidateSessionPayload } from "@/lib/db/types";

const POINTS = [
  {
    icon: BotIcon,
    title: (persona: string) => `Vous parlez à ${persona}`,
    body: "Voix et visage générés par ordinateur. Ce n’est pas une personne réelle.",
  },
  {
    icon: ClockIcon,
    title: () => "Quelques minutes",
    body: "Quelques questions sur votre expérience et vos disponibilités.",
  },
  {
    icon: ScaleIcon,
    title: () => "Aucune décision automatique",
    body: "L’IA ne note pas, ne classe pas et ne décide rien. Une personne de l’agence lit le compte rendu.",
  },
  {
    icon: ShieldCheckIcon,
    title: () => "Seul le texte est conservé",
    body: "La conversation écrite est enregistrée. L’audio et la vidéo ne le sont pas.",
  },
] as const;

/** Fullscreen pre-call disclosure: who you meet, what happens, what is kept. */
export function InterviewBrief({
  payload,
  onContinue,
}: {
  payload: CandidateSessionPayload;
  onContinue: () => void;
}) {
  const persona = payload.experience.persona_name;

  return (
    <div className="relative flex h-svh max-h-svh flex-col overflow-hidden bg-[radial-gradient(120%_80%_at_50%_-10%,color-mix(in_oklch,var(--primary)_18%,transparent),transparent_55%)]">
      <header className="shrink-0 px-5 pt-5 sm:px-8 sm:pt-6">
        <AgencyBrandHeader name={payload.agency} logoUrl={payload.branding.logo_url} href={null} />
      </header>

      <main className="flex min-h-0 flex-1 flex-col justify-center overflow-y-auto overscroll-contain px-5 py-5 sm:px-8 sm:py-6">
        <div className="mx-auto flex w-full max-w-xl flex-col gap-6 motion-safe:animate-rise sm:gap-8">
          <div className="space-y-2 sm:space-y-3">
            <p className="text-sm font-medium text-muted-foreground">Avant de commencer</p>
            <h1 className="display text-balance text-3xl font-semibold tracking-tight sm:text-5xl">
              Entretien avec {persona}
            </h1>
            <p className="max-w-md text-pretty text-sm text-muted-foreground sm:text-lg">
              Entretien mené par une intelligence artificielle pour le poste{" "}
              <span className="font-medium text-foreground">{payload.job.title}</span>.
            </p>
          </div>

          <ul className="grid gap-2.5 sm:grid-cols-2 sm:gap-3">
            {POINTS.map(({ icon: Icon, title, body }) => (
              <li key={title(persona)} className="flex gap-3 rounded-2xl bg-background/55 p-3 ring-1 ring-foreground/6 backdrop-blur-sm sm:p-3.5">
                <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-accent text-accent-foreground sm:size-9">
                  <Icon className="size-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium leading-snug">{title(persona)}</p>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </main>

      <footer className="shrink-0 border-t border-foreground/6 bg-background/70 px-5 py-4 backdrop-blur-md sm:px-8">
        <div className="mx-auto flex w-full max-w-xl justify-end">
          <Button size="lg" className="h-12 w-full rounded-full text-base sm:w-auto sm:px-8" onClick={onContinue}>
            Continuer
            <ArrowRightIcon />
          </Button>
        </div>
      </footer>
    </div>
  );
}
