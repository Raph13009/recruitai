import { Suspense } from "react";
import { JobFromBriefForm } from "@/components/recruiter/job-from-brief-form";
import { PageBody, PageHeader, PageIntro, PageSkeleton } from "@/components/recruiter/page-header";
import { requireOwner } from "@/lib/auth/dal";

export const metadata = { title: "Nouveau poste" };

/** For the Server Action of this page: the model reads the document, and can be retried. */
export const maxDuration = 300;

export default function NewJobPage() {
  return (
    <>
      <PageHeader crumbs={[{ label: "Postes", href: "/recruiter/jobs" }, { label: "Nouveau poste" }]} />
      <PageBody className="max-w-3xl">
        <Suspense fallback={<PageSkeleton />}>
          <NewJob />
        </Suspense>
      </PageBody>
    </>
  );
}

async function NewJob() {
  await requireOwner();
  return (
    <>
      <PageIntro
        title="Nouveau poste"
        description="L’IA prépare la fiche et l’entretien. Le poste est ouvert tout de suite, et vous pouvez tout corriger ensuite."
      />
      <JobFromBriefForm />
    </>
  );
}
