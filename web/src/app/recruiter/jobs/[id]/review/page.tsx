import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { CircleCheckIcon, TriangleAlertIcon } from "lucide-react";
import { JobFactsList } from "@/components/recruiter/job-facts";
import { JobPrompt } from "@/components/recruiter/job-prompt";
import { JobReviewForm } from "@/components/recruiter/job-review-form";
import { PageBody, PageHeader, PageIntro, PageSkeleton } from "@/components/recruiter/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireOwner } from "@/lib/auth/dal";
import { getAgency, getJob, jobBrief } from "@/lib/db";
import { keyPointsFor } from "@/lib/interview/key-points";
import { DEFAULT_PERSONA } from "@/lib/interview/prompt";
import { sensitiveSentences } from "@/lib/interview/sensitive-topics";

export const metadata = { title: "Vérifier le poste" };

export default function ReviewJobPage({ params }: PageProps<"/recruiter/jobs/[id]/review">) {
  return (
    <>
      <PageHeader crumbs={[{ label: "Postes", href: "/recruiter/jobs" }, { label: "Vérifier le poste" }]} />
      <PageBody className="max-w-3xl">
        <Suspense fallback={<PageSkeleton />}>
          <Review params={params} />
        </Suspense>
      </PageBody>
    </>
  );
}

async function Review({ params }: Pick<PageProps<"/recruiter/jobs/[id]/review">, "params">) {
  const [{ id }, recruiter] = await Promise.all([params, requireOwner()]);
  const [job, agency] = await Promise.all([getJob(recruiter.agency.id, id), getAgency(recruiter.agency.id)]);
  if (!job) notFound();
  if (job.facts.job_origin !== "brief_import") redirect(`/recruiter/jobs/${job.id}`);
  const brief = jobBrief(job);
  const context = job.facts.prompt_overrides?.sections?.job_context ?? "";
  const doubtful = [job.facts.tasks, job.facts.experience, context].flatMap(sensitiveSentences);

  return (
    <>
      <PageIntro
        title="Vérifiez le poste"
        description="Cette étape est facultative. Vous pourrez tout modifier plus tard."
        actions={
          <Button asChild variant="outline">
            <Link href={`/recruiter/jobs/${job.id}`}>Aller au poste</Link>
          </Button>
        }
      />
      {job.status === "open" && (
        <Alert>
          <CircleCheckIcon />
          <AlertDescription>Le poste est ouvert : vous pouvez déjà inviter des candidats.</AlertDescription>
        </Alert>
      )}
      {doubtful.length > 0 && (
        <Alert>
          <TriangleAlertIcon />
          <AlertTitle>À relire : ces phrases semblent porter sur un critère interdit à l’embauche</AlertTitle>
          <AlertDescription>
            <ul className="list-disc space-y-1 pl-4">
              {doubtful.map((sentence, i) => (
                <li key={i}>{sentence}</li>
              ))}
            </ul>
            <p>Âge, origine, santé, situation familiale… Retirez-les si elles parlent du candidat et non du travail.</p>
          </AlertDescription>
        </Alert>
      )}
      <JobReviewForm
        jobId={job.id}
        title={job.facts.job_title}
        tasks={job.facts.tasks ?? ""}
        context={context}
        keyPoints={keyPointsFor(job.facts)}
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Conditions lues dans le document</CardTitle>
          <CardDescription>
            Une erreur ou un oubli ?{" "}
            <Link href={`/recruiter/jobs/${job.id}/edit`} className="underline underline-offset-3 hover:text-foreground">
              Modifier la fiche
            </Link>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <JobFactsList brief={brief} without={["Tâches"]} />
        </CardContent>
      </Card>
      <JobPrompt jobId={job.id} brief={brief} persona={agency?.interviewer.persona_name?.trim() || DEFAULT_PERSONA} />
    </>
  );
}
