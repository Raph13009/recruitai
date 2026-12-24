import { notFound } from "next/navigation";
import { Suspense } from "react";
import { JobForm } from "@/components/recruiter/job-form";
import { PageBody, PageHeader, PageIntro, PageSkeleton } from "@/components/recruiter/page-header";
import { requireOwner } from "@/lib/auth/dal";
import { getJob } from "@/lib/db";
import { countJobVideos } from "@/lib/recording/lifecycle";

export const metadata = { title: "Modifier le poste" };

export default function EditJobPage({ params }: PageProps<"/recruiter/jobs/[id]/edit">) {
  return (
    <Suspense fallback={<EditShell />}>
      <Edit params={params} />
    </Suspense>
  );
}

function EditShell() {
  return (
    <>
      <PageHeader crumbs={[{ label: "Postes", href: "/recruiter/jobs" }, { label: "Modifier" }]} />
      <PageBody className="max-w-3xl">
        <PageSkeleton />
      </PageBody>
    </>
  );
}

async function Edit({ params }: Pick<PageProps<"/recruiter/jobs/[id]/edit">, "params">) {
  const [{ id }, recruiter] = await Promise.all([params, requireOwner()]);
  const [job, videos] = await Promise.all([
    getJob(recruiter.agency.id, id),
    countJobVideos(recruiter.agency.id, id),
  ]);
  if (!job) notFound();
  return (
    <>
      <PageHeader
        crumbs={[
          { label: "Postes", href: "/recruiter/jobs" },
          { label: job.title, href: `/recruiter/jobs/${job.id}` },
          { label: "Modifier" },
        ]}
      />
      <PageBody className="max-w-3xl">
        <PageIntro title={`Modifier : ${job.title}`} description="Les entretiens déjà passés gardent la fiche telle qu’elle était." />
        <JobForm key={job.updated_at} job={job} videos={videos} />
      </PageBody>
    </>
  );
}
