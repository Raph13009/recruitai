import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LockIcon, MessagesSquareIcon, PencilIcon, UnlockIcon } from "lucide-react";
import { changeJobStatus } from "@/app/actions/jobs";
import { BoardSkeleton, JobCandidates } from "@/components/recruiter/candidates/board-section";
import { CloseJobButton } from "@/components/recruiter/close-job-button";
import { InviteCandidate } from "@/components/recruiter/invite-candidate";
import { JobFactsList } from "@/components/recruiter/job-facts";
import { JobInterviewContentButton } from "@/components/recruiter/job-interview-content";
import { JobPrompt } from "@/components/recruiter/job-prompt";
import { JobTitleInline } from "@/components/recruiter/job-title-inline";
import { KeyPointsForm } from "@/components/recruiter/key-points-form";
import { PageBody, PageHeader, PageIntro, PageSkeleton } from "@/components/recruiter/page-header";
import { ScrollToAnchor } from "@/components/recruiter/scroll-to-anchor";
import { SessionsTable } from "@/components/recruiter/sessions-table";
import { JobStatusBadge } from "@/components/recruiter/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { canManageJobs } from "@/lib/auth/permissions";
import { requireRecruiter } from "@/lib/auth/dal";
import { getAgency, getJob, jobBrief, listSessions } from "@/lib/db";
import { candidatesAvailable } from "@/lib/db/ats";
import { keyPointsFor } from "@/lib/interview/key-points";
import { DEFAULT_PERSONA } from "@/lib/interview/prompt";
import { personalizeOpening, type CandidateIdentity } from "@/lib/interview/greeting";
import { loadPackSectionSnapshots } from "@/lib/prompt-packs/assemble";
import { jobPack } from "@/lib/prompt-packs/registry";
import { countJobVideos } from "@/lib/recording/lifecycle";

export const metadata = { title: "Poste" };

const EXAMPLE_CANDIDATE: CandidateIdentity = { civility: "monsieur", first_name: null, last_name: "Dupont" };

export default function JobPage({ params }: PageProps<"/recruiter/jobs/[id]">) {
  return (
    <>
      <PageHeader crumbs={[{ label: "Postes", href: "/recruiter/jobs" }, { label: "Fiche du poste" }]} />
      <PageBody>
        <Suspense fallback={<PageSkeleton />}>
          <JobDetail params={params} />
        </Suspense>
      </PageBody>
    </>
  );
}

async function JobDetail({ params }: Pick<PageProps<"/recruiter/jobs/[id]">, "params">) {
  const [{ id }, recruiter] = await Promise.all([params, requireRecruiter()]);
  const [job, agency, sessions, videos] = await Promise.all([
    getJob(recruiter.agency.id, id),
    getAgency(recruiter.agency.id),
    listSessions(recruiter.agency.id, { jobId: id }),
    countJobVideos(recruiter.agency.id, id),
  ]);
  if (!job) notFound();
  const brief = jobBrief(job);
  const open = job.status === "open";
  const manageJobs = canManageJobs(recruiter.role);
  const imported = job.facts.job_origin === "brief_import";
  const keyPoints = keyPointsFor(job.facts);

  const pack = jobPack(brief);
  const persona = agency?.interviewer?.persona_name?.trim() || DEFAULT_PERSONA;
  // Owners get the editor instead.
  const snapshot = pack && !manageJobs ? loadPackSectionSnapshots(pack, brief.prompt_overrides) : null;
  const openingLine = snapshot
    ? personalizeOpening(snapshot.openingTemplate.replaceAll("{persona}", persona), EXAMPLE_CANDIDATE)
    : "";

  return (
    <>
      <PageIntro
        title={
          manageJobs ? <JobTitleInline jobId={job.id} title={job.title} /> : job.title
        }
        description={
          <span className="flex flex-wrap items-center gap-2">
            <JobStatusBadge status={job.status} />
            {job.location && <span>{job.location}</span>}
            {brief.disclaimer && <Badge variant="outline">fictif</Badge>}
          </span>
        }
        actions={
          manageJobs ? (
            <>
              {!open && (
                <form action={changeJobStatus}>
                  <input type="hidden" name="id" value={job.id} />
                  <input type="hidden" name="status" value="open" />
                  <Button type="submit">
                    <UnlockIcon /> Ouvrir le poste
                  </Button>
                </form>
              )}
              {job.status !== "closed" && <CloseJobButton jobId={job.id} videos={videos} />}
            </>
          ) : undefined
        }
      />

      {candidatesAvailable() ? (
        <section aria-labelledby="candidats" className="min-w-0 space-y-4">
          <h2 id="candidats" className="text-lg font-medium">Candidats</h2>
          <Suspense fallback={<BoardSkeleton />}>
            <JobCandidates job={{ id: job.id, open }} />
            <ScrollToAnchor id="inviter" />
          </Suspense>
        </section>
      ) : (
        <ScrollToAnchor id="inviter" />
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(16rem,1fr)]">
        <div className="min-w-0 space-y-6">
          <Card id="inviter" className="scroll-mt-20">
            <CardHeader>
              <CardTitle className="text-lg">Inviter à l’entretien IA</CardTitle>
              <CardDescription>
                Ajoutez le candidat et créez son lien en une étape, puis envoyez-le par e-mail ou copiez-le.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {open ? (
                <InviteCandidate jobId={job.id} jobTitle={job.title} agency={recruiter.agency.name} />
              ) : (
                <Alert>
                  <LockIcon />
                  <AlertDescription>
                    Ce poste n’accepte pas de nouveaux entretiens.{" "}
                    {manageJobs ? "Ouvrez-le pour inviter un candidat." : "Un responsable peut l’ouvrir."}
                  </AlertDescription>
                </Alert>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Entretiens</CardTitle>
              <CardDescription>
                {sessions.length} invitation{sessions.length > 1 ? "s" : ""} ·{" "}
                {sessions.filter((s) => s.status === "completed" && s.end_reason !== "left").length} terminé
                {sessions.filter((s) => s.status === "completed" && s.end_reason !== "left").length > 1
                  ? "s"
                  : ""}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {sessions.length ? (
                <SessionsTable sessions={sessions} showEmail />
              ) : (
                <Empty className="p-4">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <MessagesSquareIcon />
                    </EmptyMedia>
                    <EmptyTitle>Aucun entretien</EmptyTitle>
                    <EmptyDescription>
                      {open ? "Invitez un candidat ci-dessus pour démarrer." : "Le poste n’est pas ouvert."}
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Points clés</CardTitle>
              <CardDescription>
                {job.facts.key_points || imported
                  ? "L’intervieweur interroge le candidat sur chacun de ces points."
                  : "Les points relevés dans les comptes rendus. Enregistrez votre propre liste pour que l’intervieweur la suive."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {manageJobs ? (
                <KeyPointsForm jobId={job.id} initial={keyPoints} />
              ) : (
                <ul className="list-disc space-y-1 pl-5 text-sm">
                  {keyPoints.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {manageJobs && <JobPrompt jobId={job.id} brief={brief} persona={persona} />}
        </div>

        <Card className="h-fit space-y-0 lg:sticky lg:top-20">
          <CardHeader>
            <CardTitle className="text-lg">Fiche du poste</CardTitle>
            <CardDescription>La seule source d’information de l’intervieweur.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <JobFactsList brief={brief} />
            {manageJobs && imported && (
              <Button asChild variant="outline" size="sm" className="w-full">
                <Link href={`/recruiter/jobs/${job.id}/edit`}>
                  <PencilIcon /> Modifier la fiche
                </Link>
              </Button>
            )}
            {snapshot && (
              <JobInterviewContentButton openingLine={openingLine} sections={snapshot.sections} />
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
