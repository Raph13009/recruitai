import { redirect } from "next/navigation";
import { Suspense } from "react";
import { JobFromBriefForm } from "@/components/recruiter/job-from-brief-form";
import { PageBody, PageHeader, PageIntro, PageSkeleton } from "@/components/recruiter/page-header";
import { canManageJobs } from "@/lib/auth/permissions";
import { requireRecruiter } from "@/lib/auth/dal";

export const metadata = { title: "Nouveau poste" };

export default function NewJobPage() {
  return (
    <>
      <PageHeader
        crumbs={[
          { label: "Postes", href: "/recruiter/jobs" },
          { label: "Nouveau poste" },
        ]}
      />
      <PageBody>
        <Suspense fallback={<PageSkeleton />}>
          <NewJob />
        </Suspense>
      </PageBody>
    </>
  );
}

async function NewJob() {
  const recruiter = await requireRecruiter();
  if (!canManageJobs(recruiter.role)) redirect("/recruiter/jobs");

  return (
    <>
      <PageIntro
        title="Nouveau poste"
        description="À partir d’un brief humain (texte ou PDF), Gemini construit la fiche et tout le système de prompts d’entretien."
      />
      <JobFromBriefForm />
    </>
  );
}
