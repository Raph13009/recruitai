import { redirect } from "next/navigation";
import { JobFromBriefForm } from "@/components/recruiter/job-from-brief-form";
import { PageBody, PageHeader, PageIntro } from "@/components/recruiter/page-header";
import { canManageJobs } from "@/lib/auth/permissions";
import { requireRecruiter } from "@/lib/auth/dal";

export const metadata = { title: "Nouveau poste" };

export default async function NewJobPage() {
  const recruiter = await requireRecruiter();
  if (!canManageJobs(recruiter.role)) redirect("/recruiter/jobs");

  return (
    <>
      <PageHeader
        crumbs={[
          { label: "Postes", href: "/recruiter/jobs" },
          { label: "Nouveau poste" },
        ]}
      />
      <PageBody>
        <PageIntro
          title="Nouveau poste"
          description="À partir d’un brief humain (texte ou PDF), Gemini construit la fiche et tout le système de prompts d’entretien."
        />
        <JobFromBriefForm />
      </PageBody>
    </>
  );
}
