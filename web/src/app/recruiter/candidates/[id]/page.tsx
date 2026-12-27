import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BriefcaseIcon } from "lucide-react";
import { IncompleteBadge } from "@/components/recruiter/candidates/badges";
import { CandidateActionsMenu } from "@/components/recruiter/candidates/candidate-actions";
import { CandidateCv } from "@/components/recruiter/candidates/candidate-cv";
import { CandidateDetails } from "@/components/recruiter/candidates/candidate-details";
import { CreateInterviewLink } from "@/components/recruiter/candidates/interview-link-button";
import { InterviewLinks } from "@/components/recruiter/candidates/interview-links";
import { MatchPanel } from "@/components/recruiter/candidates/match-panel";
import { ApplicationStage } from "@/components/recruiter/candidates/stage-select";
import { RefreshWhile } from "@/components/recruiter/candidates/use-refresh-while";
import { PageBody, PageHeader, PageIntro, PageSkeleton } from "@/components/recruiter/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Separator } from "@/components/ui/separator";
import { linkBlocker } from "@/lib/ats/board";
import { attachAgencySessions } from "@/lib/ats/candidates";
import { loadCandidateFile } from "@/lib/ats/queries";
import type { CandidateFile, CandidateView } from "@/lib/ats/views";
import { requireRecruiter } from "@/lib/auth/dal";
import { canManageAgency } from "@/lib/auth/permissions";
import { listJobs } from "@/lib/db";
import { candidatesAvailable } from "@/lib/db/ats";
import { formatShortDate } from "@/lib/format";

export const metadata = { title: "Candidat" };

export default function CandidatePage({ params }: PageProps<"/recruiter/candidates/[id]">) {
  return (
    <>
      <PageHeader crumbs={[{ label: "Candidats", href: "/recruiter/candidates" }, { label: "Fiche du candidat" }]} />
      <PageBody>
        <Suspense fallback={<PageSkeleton />}>
          <CandidateRecord params={params} />
        </Suspense>
      </PageBody>
    </>
  );
}

async function CandidateRecord({ params }: Pick<PageProps<"/recruiter/candidates/[id]">, "params">) {
  const [{ id }, recruiter] = await Promise.all([params, requireRecruiter()]);
  if (!candidatesAvailable()) notFound();
  await attachAgencySessions(recruiter.agency.id);
  const [file, jobs] = await Promise.all([
    loadCandidateFile(recruiter.agency.id, id),
    listJobs(recruiter.agency.id),
  ]);
  if (!file) notFound();
  const { candidate, cv, applications } = file;
  const applied = new Set(applications.map((application) => application.jobId));
  const attachable = jobs
    .filter((job) => job.status === "open" && !applied.has(job.id))
    .map(({ id, title }) => ({ id, title }));

  return (
    <>
      <PageIntro
        title={candidate.label}
        description={
          <span className="flex flex-wrap items-center gap-2 text-sm">
            {!candidate.email && <IncompleteBadge />}
            {candidate.archived && <Badge variant="outline">Archivé</Badge>}
            Dernier contact le {formatShortDate(candidate.lastContactAt)}
          </span>
        }
        actions={
          <CandidateActionsMenu
            candidateId={candidate.id}
            label={candidate.label}
            archived={candidate.archived}
            jobs={attachable}
            canErase={canManageAgency(recruiter.role)}
          />
        }
      >
        <CandidateDetails candidate={candidate} />
      </PageIntro>
      <RefreshWhile
        pending={applications.filter(({ match }) => match.state === "pending").map(({ applicationId }) => applicationId)}
      />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(17rem,1fr)]">
        <div className="min-w-0 space-y-6">
          {applications.map((application) => (
            <ApplicationCard key={application.applicationId} application={application} candidate={candidate} />
          ))}
          {!applications.length && (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <BriefcaseIcon />
                </EmptyMedia>
                <EmptyTitle>Aucune candidature</EmptyTitle>
                <EmptyDescription>Ajoutez ce candidat à un poste pour comparer son CV et créer un entretien.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </div>
        <CandidateCv candidateId={candidate.id} cv={cv} />
      </div>
    </>
  );
}

function ApplicationCard({
  application,
  candidate,
}: {
  application: CandidateFile["applications"][number];
  candidate: CandidateView;
}) {
  const { applicationId, jobId, jobTitle, jobOpen, stage, match, links } = application;
  const blocker = linkBlocker({ email: candidate.email, hasJob: jobId !== null, jobOpen });
  return (
    <Card>
      <CardHeader className="gap-3">
        <CardTitle className="display text-2xl font-semibold [overflow-wrap:anywhere]">
          <h2>
            {jobId ? (
              <Link href={`/recruiter/jobs/${jobId}`} className="hover:underline">
                {jobTitle}
              </Link>
            ) : (
              jobTitle
            )}
          </h2>
        </CardTitle>
        <div className="flex flex-wrap items-center gap-2">
          <ApplicationStage applicationId={applicationId} stage={stage} />
          <CreateInterviewLink
            target={{ applicationId, candidate }}
            blocker={blocker}
            variant={links.length ? "outline" : "default"}
          />
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        <MatchPanel applicationId={applicationId} candidateId={candidate.id} match={match} />
        <Separator />
        <section className="space-y-3">
          <h3 className="text-base font-semibold">Bilan Entretien</h3>
          <InterviewLinks links={links} />
        </section>
      </CardContent>
    </Card>
  );
}
