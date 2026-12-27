import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LockIcon, PencilIcon, UnlockIcon, UsersIcon } from "lucide-react";
import { changeJobStatus } from "@/app/actions/jobs";
import { CloseJobButton } from "@/components/recruiter/close-job-button";
import { InviteCandidate } from "@/components/recruiter/invite-candidate";
import { JobFactsList } from "@/components/recruiter/job-facts";
import { JobInterviewContentButton } from "@/components/recruiter/job-interview-content";
import { JobPrompt } from "@/components/recruiter/job-prompt";
import { SalaryVisibility } from "@/components/recruiter/salary-visibility";
import { JobTitleInline } from "@/components/recruiter/job-title-inline";
import { KeyPointsForm } from "@/components/recruiter/key-points-form";
import { PageBody, PageHeader, PageIntro, PageSkeleton } from "@/components/recruiter/page-header";
import { SessionsTable } from "@/components/recruiter/sessions-table";
import { JobStatusBadge } from "@/components/recruiter/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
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

const EXAMPLE_CANDIDATE: CandidateIdentity = { civility: "monsieur", first_name: "Paul", last_name: "Dupont" };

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
    candidatesAvailable() ? Promise.resolve([]) : listSessions(recruiter.agency.id, { jobId: id }),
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
  const snapshot = pack && !manageJobs ? loadPackSectionSnapshots(pack, brief.prompt_overrides) : null;
  const openingLine = snapshot
    ? personalizeOpening(snapshot.openingTemplate.replaceAll("{persona}", persona), EXAMPLE_CANDIDATE)
    : "";

  return (
    <>
      <PageIntro
        title={manageJobs ? <JobTitleInline jobId={job.id} title={job.title} /> : job.title}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <JobStatusBadge status={job.status} />
            {job.location && <span>{job.location}</span>}
            {brief.disclaimer && <Badge variant="outline">fictif</Badge>}
          </span>
        }
        actions={
          <>
            {candidatesAvailable() && (
              <Button asChild variant="outline">
                <Link href={`/recruiter/candidates?poste=${job.id}`}>
                  <UsersIcon /> Candidats
                </Link>
              </Button>
            )}
            {manageJobs && (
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
            )}
          </>
        }
      />

      <div className="space-y-6">
        {imported && manageJobs && (
          <Alert>
            <AlertDescription>
              Vérifiez la fiche et les points clés. Vous pourrez tout modifier plus tard.
            </AlertDescription>
          </Alert>
        )}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Fiche du poste</CardTitle>
            <CardDescription>Ce que l’IA a lu dans le document. Corrigez si besoin.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <JobFactsList brief={brief} without={["Tâches", "Expérience"]} />
            {manageJobs && (brief.salary_note || brief.salary_gross_hourly_eur) && (
              <SalaryVisibility jobId={job.id} hidden={Boolean(brief.salary_hidden)} />
            )}
            {manageJobs && imported && (
              <Button asChild variant="outline" size="sm">
                <Link href={`/recruiter/jobs/${job.id}/edit`}>
                  <PencilIcon /> Modifier la fiche
                </Link>
              </Button>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Détails</CardTitle>
            <CardDescription>La seule source d’information de l’intervieweur.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <JobFactsList brief={brief} without={["Lieu", "Contrat", "Début", "Horaires", "Salaire"]} />
            {snapshot && <JobInterviewContentButton openingLine={openingLine} sections={snapshot.sections} />}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Points clés</CardTitle>
            <CardDescription>
              {job.facts.key_points || imported
                ? "Ajoutez ou retirez les points sur lesquels l’intervieweur doit interroger le candidat."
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

        {!candidatesAvailable() && (
          <>
            <Card id="inviter" className="scroll-mt-20">
              <CardHeader>
                <CardTitle className="text-lg">Inviter un candidat</CardTitle>
                <CardDescription>
                  Indiquez son nom et son e-mail. Vous obtenez un lien à lui envoyer pour qu’il passe l’entretien.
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
              </CardHeader>
              <CardContent>
                {sessions.length ? (
                  <SessionsTable sessions={sessions} showEmail />
                ) : (
                  <Empty className="p-4">
                    <EmptyHeader>
                      <EmptyTitle>Aucun entretien</EmptyTitle>
                      <EmptyDescription>
                        {open ? "Invitez un candidat ci-dessus pour démarrer." : "Le poste n’est pas ouvert."}
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </>
  );
}
