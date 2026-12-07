import { Suspense } from "react";
import { cookies } from "next/headers";
import Link from "next/link";
import { LabFlow } from "@/components/recruiter/lab-flow";
import { PageSkeleton } from "@/components/recruiter/page-header";
import { Button } from "@/components/ui/button";
import { requireOwner } from "@/lib/auth/dal";
import { labJobBriefForPreference, labPersona } from "@/lib/lab/config";
import { LAB_COOKIE, LAB_ENGINES, parseLabPreference } from "@/lib/tavus/lab";

export const metadata = { title: "Lab · test", robots: { index: false, follow: false } };

export default function LabRunPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <LabRunBody />
    </Suspense>
  );
}

async function LabRunBody() {
  await requireOwner();

  const jar = await cookies();
  const pref = parseLabPreference(jar.get(LAB_COOKIE)?.value);
  if (!pref) {
    return (
      <div className="mx-auto flex min-h-[50vh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
        <p className="text-sm text-muted-foreground">Aucun test Lab en cours. Choisis d’abord un mode et une voix.</p>
        <Button asChild>
          <Link href="/recruiter/lab">Ouvrir le Lab</Link>
        </Button>
      </div>
    );
  }

  const stackLabel = LAB_ENGINES.find((e) => e.id === pref.engine)?.label ?? pref.engine;
  const job = labJobBriefForPreference(pref);

  return (
    <LabFlow
      payload={{
        persona: labPersona(pref),
        jobTitle: job.job_title,
        wantVideo: pref.avatarProvider !== "none",
        stackLabel,
      }}
    />
  );
}
