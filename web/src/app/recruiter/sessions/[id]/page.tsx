import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ExternalLinkIcon, HourglassIcon, SquareIcon } from "lucide-react";
import { closeSession } from "@/app/actions/sessions";
import { CopyButton, DeleteSessionButton, ExportSessionMenu } from "@/components/recruiter/actions";
import { buildAttemptPanes } from "@/components/recruiter/attempt-panes";
import { AttemptSwitcher } from "@/components/recruiter/attempt-switcher";
import { PageBody, PageHeader, PageIntro, PageSkeleton } from "@/components/recruiter/page-header";
import { modeLabel, SessionStatusBadge } from "@/components/recruiter/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { attachSession, candidatesOfSessions } from "@/lib/ats/candidates";
import { requireRecruiter } from "@/lib/auth/dal";
import {
  durationSeconds,
  enrichSparseSessionReports,
  getAgency,
  getJob,
  getSession,
  getTranscript,
  listReports,
} from "@/lib/db";
import { candidatesAvailable } from "@/lib/db/ats";
import { listConsents, listRecordings, listReviews } from "@/lib/db/replay";
import { formatDateTime, formatDuration } from "@/lib/format";

export const metadata = { title: "Compte rendu" };

export default function SessionPage({ params }: PageProps<"/recruiter/sessions/[id]">) {
  return (
    <>
      <PageHeader crumbs={[{ label: "Entretiens", href: "/recruiter/sessions" }, { label: "Compte rendu" }]} />
      <PageBody>
        <Suspense fallback={<PageSkeleton />}>
          <SessionDetail params={params} />
        </Suspense>
      </PageBody>
    </>
  );
}

async function interviewLink(token: string): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const local = host.startsWith("localhost") || host.startsWith("127.");
  const protocol = h.get("x-forwarded-proto") ?? (local ? "http" : "https");
  return `${protocol}://${host}/interview/${token}`;
}

async function SessionDetail({ params }: Pick<PageProps<"/recruiter/sessions/[id]">, "params">) {
  const [{ id }, recruiter] = await Promise.all([params, requireRecruiter()]);
  const found = await getSession(recruiter.agency.id, id);
  if (!found) notFound();
  const session = await attachSession(found);
  const person = (await candidatesOfSessions(recruiter.agency.id, [session])).get(session.id);
  const name = person?.label ?? session.candidate_label;
  // Backfill empty factual reports from transcript (Gemini) when live tools recorded nothing.
  await enrichSparseSessionReports(recruiter.agency.id, session.id).catch((err) => {
    console.error("[session] enrichSparseSessionReports failed", err);
  });
  const [job, reports, transcript, agency, recordings, consents, reviews] = await Promise.all([
    getJob(recruiter.agency.id, session.job_id),
    listReports(session.id),
    getTranscript(session.id),
    getAgency(recruiter.agency.id),
    listRecordings({ sessionId: session.id }),
    listConsents(session.id),
    listReviews(session.id),
  ]);
  const persona = agency?.interviewer.persona_name ?? "Intervieweur";
  const duration = durationSeconds(session);
  const mode = modeLabel(session.mode, session.engine);
  const link = await interviewLink(session.token);
  const maxAttempts = session.max_attempts ?? 1;
  const attemptsUsed = session.attempts_used ?? 0;
  const attemptsLeft = Math.max(0, maxAttempts - attemptsUsed);
  const linkOpen = attemptsLeft > 0 || session.status !== "completed";

  const transcriptsByAttempt = new Map<number, typeof transcript>();
  for (const turn of transcript) {
    const n = turn.attempt_number ?? 1;
    const list = transcriptsByAttempt.get(n) ?? [];
    list.push(turn);
    transcriptsByAttempt.set(n, list);
  }
  const panes = buildAttemptPanes({
    maxAttempts, attemptsUsed, reports, transcriptsByAttempt, recordings, consents, reviews,
  });
  const defaultAttempt =
    [...panes].reverse().find((p) => p.report)?.attempt
    ?? (attemptsUsed > 0 ? attemptsUsed : 1);
  const hasAnyReport = reports.length > 0;
  const contact = {
    id: session.id,
    jobId: session.job_id,
    candidateEmail: session.candidate_email,
    inviteHref: candidatesAvailable()
      ? `/recruiter/candidates?poste=${session.job_id}`
      : `/recruiter/jobs/${session.job_id}#inviter`,
  };

  const meta = [
    job && (
      <Link key="job" href={`/recruiter/jobs/${job.id}`} className="hover:text-foreground hover:underline">
        {job.title}
      </Link>
    ),
    `Créé le ${formatDateTime(session.created_at)}`,
    session.completed_at && `Terminé le ${formatDateTime(session.completed_at)}`,
    duration !== null && `Durée ${formatDuration(duration)}`,
    mode,
    `${attemptsUsed}/${maxAttempts} tentative${maxAttempts > 1 ? "s" : ""}`,
  ].filter(Boolean);

  return (
    <>
      <PageIntro
        title={
          person ? (
            <Link href={`/recruiter/candidates/${person.id}`} className="hover:underline">
              {name}
            </Link>
          ) : (
            name
          )
        }
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <SessionStatusBadge status={session.status} endReason={session.end_reason} />
            {session.is_synthetic && <Badge variant="outline">fictif</Badge>}
            {meta.map((item, i) => (
              <span key={i}>{item}</span>
            ))}
          </span>
        }
        actions={
          <>
            {hasAnyReport && <ExportSessionMenu sessionId={session.id} />}
            {session.status === "in_progress" && (
              <form action={closeSession}>
                <input type="hidden" name="id" value={session.id} />
                <Button type="submit" variant="outline">
                  <SquareIcon /> Clore l’entretien
                </Button>
              </form>
            )}
            <DeleteSessionButton id={session.id} label={name} />
          </>
        }
      />

      {linkOpen && (
        <Card className="mb-6">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Lien d’entretien</CardTitle>
            <CardDescription>
              {attemptsLeft} tentative{attemptsLeft > 1 ? "s" : ""} restante{attemptsLeft > 1 ? "s" : ""} sur {maxAttempts}.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <code className="min-w-0 flex-1 truncate rounded-md bg-muted px-3 py-2 text-xs">{link}</code>
            <div className="flex flex-wrap gap-2">
              <CopyButton value={link} label="Copier" size="sm" />
              <Button asChild variant="outline" size="sm">
                <a href={link} target="_blank" rel="noreferrer">
                  <ExternalLinkIcon /> Ouvrir
                </a>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {hasAnyReport || session.status === "in_progress" || attemptsUsed > 0 ? (
        <AttemptSwitcher
          session={contact}
          attempts={panes}
          persona={persona}
          defaultAttempt={defaultAttempt}
          inProgress={session.status === "in_progress"}
        />
      ) : session.status === "created" ? (
        <Card>
          <CardContent>
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <HourglassIcon />
                </EmptyMedia>
                <EmptyTitle>En attente du candidat</EmptyTitle>
                <EmptyDescription>
                  Le lien n’a pas encore été utilisé. Le compte rendu apparaîtra ici à la fin de l’entretien.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <p className="text-sm text-muted-foreground">Utilisez le lien ci-dessus pour l’envoyer au candidat.</p>
              </EmptyContent>
            </Empty>
          </CardContent>
        </Card>
      ) : (
        <AttemptSwitcher
          session={contact}
          attempts={panes}
          persona={persona}
          defaultAttempt={defaultAttempt}
          inProgress={false}
        />
      )}
    </>
  );
}
