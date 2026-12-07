import { Suspense } from "react";
import { TavusLabPanel } from "@/components/recruiter/tavus-lab-panel";
import { PageSkeleton } from "@/components/recruiter/page-header";
import { requireOwner } from "@/lib/auth/dal";

export const metadata = { title: "Lab" };

/** Owner-only lab: Pipecat orchestration + voice picker. */
export default function LabPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="display text-3xl font-semibold tracking-tight">Lab</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Sandbox Pipecat : orchestration vocale seule, choix de voix OpenAI / ElevenLabs, fiche test fixe,
          rien n’est sauvegardé. Les entretiens candidats restent inchangés.
        </p>
      </div>
      <Suspense fallback={<PageSkeleton />}>
        <LabBody />
      </Suspense>
    </div>
  );
}

async function LabBody() {
  await requireOwner();
  return <TavusLabPanel />;
}
