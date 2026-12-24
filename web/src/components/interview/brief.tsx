"use client";

import Link from "next/link";
import { ArrowRightIcon, BotIcon, ClockIcon, ScaleIcon, ShieldCheckIcon, VideoIcon } from "lucide-react";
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
    icon: ScaleIcon,
    title: () => "Une IA résume vos réponses",
    body: "Le recruteur reçoit un résumé et une appréciation par critère du poste. Pas de note globale, pas de classement, aucune décision automatique : une personne de l’agence décide.",
  },
  {
    icon: ShieldCheckIcon,
    title: () => "Le texte est conservé",
    body: "La conversation écrite est enregistrée et analysée. Le débit, la longueur des réponses, les hésitations et le temps de réflexion sont mesurés à titre indicatif et ne comptent dans aucun critère. Vos émotions, votre visage et le ton de votre voix ne sont jamais analysés.",
  },
  {
    icon: ClockIcon,
    title: () => "Quelques minutes",
    body: "Quelques questions sur votre expérience et vos disponibilités.",
  },
] as const;

/** Fullscreen pre-call disclosure: who you meet, what happens, what is kept. */
export function InterviewBrief({
  payload,
  onContinue,
}: {
  payload: CandidateSessionPayload;
  /** The candidate's answer about the recording, or null when the page did not ask. */
  onContinue: (recording: boolean | null) => void;
}) {
  const persona = payload.experience.persona_name;

  return (
    <div className="relative flex h-svh max-h-svh flex-col overflow-hidden bg-[radial-gradient(120%_80%_at_50%_-10%,color-mix(in_oklch,var(--primary)_18%,transparent),transparent_55%)]">
      <header className="shrink-0 px-5 pt-5 sm:px-8 sm:pt-6">
        <AgencyBrandHeader name={payload.agency} logoUrl={payload.branding.logo_url} href={null} />
      </header>

      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-5 py-5 sm:px-8 sm:py-6">
        <div className="m-auto flex w-full max-w-xl flex-col gap-6 motion-safe:animate-rise sm:gap-8">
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

          <p className="text-sm text-muted-foreground">
            En savoir plus :{" "}
            {/* In a new tab, so that the interview stays open. */}
            <Link href="/confidentialite" target="_blank" className="text-foreground underline underline-offset-2">
              confidentialité et droits
            </Link>
          </p>
          {!payload.recording_available && (
            <p className="text-sm text-muted-foreground">L’audio et la vidéo de cet entretien ne sont pas enregistrés.</p>
          )}
        </div>
      </main>

      <footer className="shrink-0 border-t border-foreground/6 bg-background/70 px-5 py-4 backdrop-blur-md sm:px-8">
        {payload.recording_available ? (
          <div className="mx-auto grid w-full max-w-xl gap-2.5 sm:grid-cols-2 sm:gap-3">
            <section aria-labelledby="recording-title" className="text-sm sm:col-span-2">
              <h2 id="recording-title" className="flex items-center gap-2 font-medium">
                <VideoIcon className="size-4" /> Enregistrement vidéo
              </h2>
              <ul className="mt-1.5 space-y-0.5 leading-snug text-muted-foreground">
                <li>Le recruteur pourra revoir vos réponses.</li>
                <li>Conservation : 60 jours maximum, ou jusqu’à la clôture du poste.</li>
                <li>Vous pouvez demander la suppression à tout moment.</li>
                <li>Sans enregistrement, l’entretien est identique. Seul le texte est conservé et analysé.</li>
              </ul>
            </section>
            {/* Same look for both answers: neither one is suggested. */}
            <Button size="lg" variant="outline" className="h-12 rounded-full text-base" onClick={() => onContinue(true)}>
              Accepter l’enregistrement
            </Button>
            <Button size="lg" variant="outline" className="h-12 rounded-full text-base" onClick={() => onContinue(false)}>
              Continuer sans enregistrement
            </Button>
          </div>
        ) : (
          <div className="mx-auto flex w-full max-w-xl justify-end">
            <Button size="lg" className="h-12 w-full rounded-full text-base sm:w-auto sm:px-8" onClick={() => onContinue(null)}>
              Continuer
              <ArrowRightIcon />
            </Button>
          </div>
        )}
      </footer>
    </div>
  );
}
