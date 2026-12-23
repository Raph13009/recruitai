import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LockIcon, MessagesSquareIcon, UnlockIcon } from "lucide-react";
import { changeJobStatus } from "@/app/actions/jobs";
import { CloseJobButton } from "@/components/recruiter/close-job-button";
import { InviteCandidate } from "@/components/recruiter/invite-candidate";
import { JobInterviewContentButton } from "@/components/recruiter/job-interview-content";
import { JobTitleInline } from "@/components/recruiter/job-title-inline";
import { PageBody, PageHeader, PageIntro, PageSkeleton } from "@/components/recruiter/page-header";
import { SessionsTable } from "@/components/recruiter/sessions-table";
import { JobStatusBadge } from "@/components/recruiter/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { canManageJobs } from "@/lib/auth/permissions";
import { isSupportAdmin, requireRecruiter } from "@/lib/auth/dal";
import { getAgency, getJob, jobBrief, listSessions } from "@/lib/db";
import { formatJobSalary } from "@/lib/format";
import { DEFAULT_PERSONA } from "@/lib/interview/prompt";
import { loadPackSectionSnapshots } from "@/lib/prompt-packs/assemble";
import { getPromptPack } from "@/lib/prompt-packs/registry";
import { countJobVideos } from "@/lib/recording/lifecycle";

export const metadata = { title: "Poste" };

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
  const draft = job.status === "draft";
  const manageJobs = canManageJobs(recruiter.role);
  const platformAdmin = isSupportAdmin(recruiter);

  const packId = brief.prompt_pack_id ?? brief.scenario_id;
  const pack = getPromptPack(packId);
  const persona = agency?.interviewer?.persona_name?.trim() || DEFAULT_PERSONA;
  const snapshot = pack ? loadPackSectionSnapshots(pack, brief.prompt_overrides) : null;
  const openingLine = snapshot
    ? snapshot.openingTemplate.replaceAll("{persona}", persona)
    : "";

  const facts: [string, string][] = [
    ["Lieu", brief.location],
    ["Contrat", brief.contract],
    ["Début", brief.start_date_fr],
    ["Horaires", brief.working_hours.join(" ou ")],
    ["Salaire", formatJobSalary(brief)],
    ["Tâches", brief.tasks],
    ["Expérience", brief.experience],
  ];

  return (
    <>
      <PageIntro
        title={
          manageJobs ? <JobTitleInline jobId={job.id} title={job.title} /> : job.title
        }
        description={
          <span className="flex flex-wrap items-center gap-2">
            <JobStatusBadge status={job.status} />
            <span>{job.location}</span>
            {brief.disclaimer && <Badge variant="outline">fictif</Badge>}
            {draft && <Badge variant="outline">bêta · en attente</Badge>}
          </span>
        }
        actions={
          manageJobs && open ? (
            <CloseJobButton jobId={job.id} videos={videos} />
          ) : manageJobs && !draft ? (
            <form action={changeJobStatus}>
              <input type="hidden" name="id" value={job.id} />
              <input type="hidden" name="status" value="open" />
              <Button type="submit">
                <UnlockIcon /> Ouvrir le poste
              </Button>
            </form>
          ) : manageJobs && draft && platformAdmin ? (
            <Button asChild>
              <Link href="/recruiter/jobs/admin">Valider dans l’admin</Link>
            </Button>
          ) : undefined
        }
      />

      {draft && (
        <Alert>
          <LockIcon />
          <AlertDescription>
            Poste créé en brouillon (bêta). Il reste fermé aux candidats jusqu’à validation par
            l’équipe Siveva.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(16rem,1fr)]">
        <div className="min-w-0 space-y-6">
          <Card id="inviter" className="scroll-mt-20">
            <CardHeader>
              <CardTitle className="text-lg">Nouveau candidat</CardTitle>
              <CardDescription>Créez un lien, puis envoyez-le par e-mail ou copiez-le.</CardDescription>
            </CardHeader>
            <CardContent>
              {open ? (
                <InviteCandidate jobId={job.id} jobTitle={job.title} agency={recruiter.agency.name} />
              ) : (
                <Alert>
                  <LockIcon />
                  <AlertDescription>
                    {draft
                      ? "En attente de validation admin — pas encore d’invitations possibles."
                      : "Ce poste n’accepte pas de nouveaux entretiens. Ouvrez-le pour inviter un candidat."}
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
                    <EmptyDescription>Ajoutez un candidat ci-dessus pour démarrer.</EmptyDescription>
                  </EmptyHeader>
                </Empty>
              )}
            </CardContent>
          </Card>
        </div>

        <Card className="h-fit space-y-0 lg:sticky lg:top-20">
          <CardHeader>
            <CardTitle className="text-lg">Fiche du poste</CardTitle>
            <CardDescription>La seule source d’information de l’intervieweur.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="divide-y text-sm">
              {facts.map(([label, value]) => (
                <div key={label} className="grid grid-cols-[6.5rem_1fr] gap-3 py-2.5">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="[overflow-wrap:anywhere]">{value}</dd>
                </div>
              ))}
            </dl>
            {snapshot && (
              <JobInterviewContentButton openingLine={openingLine} sections={snapshot.sections} />
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
