import Link from "next/link";
import { Suspense } from "react";
import { BriefcaseIcon, PlusIcon } from "lucide-react";
import { PageBody, PageHeader, PageIntro, PageSkeleton } from "@/components/recruiter/page-header";
import { JobStatusBadge } from "@/components/recruiter/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { canManageJobs } from "@/lib/auth/permissions";
import { requireRecruiter } from "@/lib/auth/dal";
import { getDashboard } from "@/lib/db";
import { formatDateTime, formatJobSalary } from "@/lib/format";

export const metadata = { title: "Postes" };

export default function JobsPage() {
  return (
    <>
      <PageHeader crumbs={[{ label: "Postes" }]} />
      <PageBody>
        <Suspense fallback={<PageSkeleton />}>
          <Jobs />
        </Suspense>
      </PageBody>
    </>
  );
}

async function Jobs() {
  const recruiter = await requireRecruiter();
  const { jobs } = await getDashboard(recruiter.agency.id);
  const manageJobs = canManageJobs(recruiter.role);

  return (
    <>
      <PageIntro
        title="Postes"
        description="Chaque poste correspond à un système de prompts d’entretien (contexte, objectifs, garde-fous)."
        actions={
          manageJobs ? (
            <Button asChild>
              <Link href="/recruiter/jobs/new">
                <PlusIcon /> Nouveau poste
              </Link>
            </Button>
          ) : undefined
        }
      />

      {!jobs.length ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <BriefcaseIcon />
            </EmptyMedia>
            <EmptyTitle>Aucun poste</EmptyTitle>
            <EmptyDescription>
              {manageJobs
                ? "Créez un poste depuis un brief client, ou attendez la synchro des packs d’entretien."
                : "Les systèmes de prompts d’entretien apparaîtront ici au prochain chargement."}
            </EmptyDescription>
          </EmptyHeader>
          {manageJobs && (
            <EmptyContent>
              <Button asChild>
                <Link href="/recruiter/jobs/new">
                  <PlusIcon /> Nouveau poste
                </Link>
              </Button>
            </EmptyContent>
          )}
        </Empty>
      ) : (
        <Card className="py-0">
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Poste</TableHead>
                  <TableHead>Statut</TableHead>
                  <TableHead className="hidden md:table-cell">Salaire</TableHead>
                  <TableHead className="hidden sm:table-cell">Entretiens</TableHead>
                  <TableHead className="hidden lg:table-cell">Début</TableHead>
                  <TableHead className="hidden lg:table-cell pr-4">Modifié le</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {jobs.map((job) => (
                  <TableRow key={job.id}>
                    <TableCell className="max-w-[18rem] pl-4">
                      <Link href={`/recruiter/jobs/${job.id}`} className="block truncate font-medium hover:underline">
                        {job.title}
                      </Link>
                      <span className="text-xs text-muted-foreground">{job.location}</span>
                    </TableCell>
                    <TableCell>
                      <JobStatusBadge status={job.status} />
                    </TableCell>
                    <TableCell className="hidden tabular-nums text-muted-foreground md:table-cell">
                      {formatJobSalary(job.brief)}
                    </TableCell>
                    <TableCell className="hidden tabular-nums text-muted-foreground sm:table-cell">
                      {job.completed} terminé{job.completed > 1 ? "s" : ""} / {job.sessions}
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground lg:table-cell">{job.brief.start_date_fr}</TableCell>
                    <TableCell className="hidden pr-4 text-muted-foreground lg:table-cell">{formatDateTime(job.updated_at)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </>
  );
}
