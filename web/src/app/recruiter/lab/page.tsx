import { Suspense } from "react";
import { TavusLabPanel } from "@/components/recruiter/tavus-lab-panel";
import { PageSkeleton } from "@/components/recruiter/page-header";
import { requireOwner } from "@/lib/auth/dal";
import { env } from "@/lib/env";

export const metadata = { title: "Lab" };

/** Owner-only lab to A/B voices and avatars without touching agency Settings. */
export default function LabPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="display text-3xl font-semibold tracking-tight">Lab</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Sandbox isolé : voix / avatar choisis ici, prénom = nom de la voix (pas Settings), fiche test fixe,
          rien n’est sauvegardé. Les entretiens candidats restent inchangés.
          {env.isProduction() && !env.tavusAllowProduction()
            ? " Tavus est bloqué en production tant que TAVUS_ALLOW_PRODUCTION n’est pas activé."
            : null}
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
