"use client";

import Link from "next/link";
import { ArrowRightIcon } from "lucide-react";
import { AgencyBrandHeader } from "@/components/interview/agency-brand-header";
import { Button } from "@/components/ui/button";
import type { CandidateSessionPayload } from "@/lib/db/types";

const POINTS = [
  {
    title: (persona: string) => `Vous parlez à ${persona}`,
    body: "Voix et visage générés par ordinateur. Ce n’est pas une personne réelle.",
  },
  {
    title: () => "Une IA résume vos réponses",
    body: "Le recruteur reçoit un résumé et une appréciation par critère du poste. Pas de note globale, pas de classement, aucune décision automatique : une personne de l’agence décide.",
  },
  {
    title: () => "Le texte est conservé",
    body: "La conversation écrite est enregistrée et analysée. Le débit, la longueur des réponses, les hésitations et le temps de réflexion sont mesurés à titre indicatif et ne comptent dans aucun critère. Vos émotions, votre visage et le ton de votre voix ne sont jamais analysés.",
  },
] as const;

function PrivacyLink() {
  return (
    <Link href="/confidentialite" target="_blank" className="text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground">
      Confidentialité et droits
    </Link>
  );
}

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
    <div className="flex min-h-svh flex-col bg-background">
      <header className="px-6 py-6 sm:px-10 sm:py-8">
        <AgencyBrandHeader name={payload.agency} logoUrl={payload.branding.logo_url} href={null} />
      </header>

      <main className="flex flex-1 px-6 pb-36 sm:px-10 lg:items-center lg:pb-16">
        <div className="mx-auto grid w-full max-w-5xl gap-10 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:items-start lg:gap-20">
          <div className="lg:pt-2">
            <p className="text-sm text-muted-foreground">{payload.job.title}</p>
            <h1 className="display mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
              Entretien avec {persona}
            </h1>
            <p className="mt-4 max-w-sm text-base leading-relaxed text-muted-foreground">
              Entretien mené par une intelligence artificielle. Quelques questions sur votre expérience et vos disponibilités.
            </p>
            <div className="mt-8 hidden flex-col items-start gap-4 lg:flex">
              <Button size="lg" className="h-11 px-6" onClick={onContinue}>
                Continuer
                <ArrowRightIcon />
              </Button>
              {/* In a new tab, so that the interview stays open. */}
              <PrivacyLink />
            </div>
          </div>

          <ul className="divide-y border-y lg:border-y-0">
            {POINTS.map(({ title, body }) => (
              <li key={title(persona)} className="py-5 first:pt-5 lg:first:pt-0">
                <p className="font-medium">{title(persona)}</p>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{body}</p>
              </li>
            ))}
          </ul>
        </div>
      </main>

      <div className="fixed inset-x-0 bottom-0 border-t bg-background/95 px-6 py-4 backdrop-blur-sm lg:hidden">
        <Button size="lg" className="h-11 w-full" onClick={onContinue}>
          Continuer
          <ArrowRightIcon />
        </Button>
        <p className="mt-3 text-center">
          <PrivacyLink />
        </p>
      </div>
    </div>
  );
}
