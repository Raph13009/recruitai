import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { UsersIcon } from "lucide-react";
import { BoardSkeleton } from "@/components/recruiter/candidates/board-section";
import { CandidateBoard } from "@/components/recruiter/candidates/candidate-board";
import { CandidateTable } from "@/components/recruiter/candidates/candidate-table";
import { PageBody, PageHeader, PageIntro } from "@/components/recruiter/page-header";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { attachAgencySessions } from "@/lib/ats/candidates";
import { loadBoard, loadCandidates } from "@/lib/ats/queries";
import { requireRecruiter } from "@/lib/auth/dal";
import { listJobs } from "@/lib/db";
import { candidatesAvailable } from "@/lib/db/ats";
import { cn } from "@/lib/utils";

export const metadata = { title: "Candidats" };

export default function CandidatesPage({ searchParams }: PageProps<"/recruiter/candidates">) {
  return (
    <>
      <PageHeader crumbs={[{ label: "Candidats" }]} />
      <PageBody>
        <PageIntro title="Candidats" description="Une seule fiche par personne, avec ses CV, ses candidatures et ses entretiens." />
        <Suspense fallback={<BoardSkeleton />}>
          <Candidates searchParams={searchParams} />
        </Suspense>
      </PageBody>
    </>
  );
}

async function Candidates({ searchParams }: Pick<PageProps<"/recruiter/candidates">, "searchParams">) {
  const [{ agency }, params] = await Promise.all([requireRecruiter(), searchParams]);
  if (!candidatesAvailable()) notFound();
  await attachAgencySessions(agency.id);
  const jobs = await listJobs(agency.id);
  const job = typeof params.poste === "string" ? jobs.find((item) => item.id === params.poste) : undefined;
  const filtre = typeof params.filtre === "string" ? params.filtre : undefined;
  const archived = filtre === "archives";
  const spontaneous = !job && filtre === "spontanees";
  const filters = [
    { id: "tous", label: "Tous", href: "/recruiter/candidates", current: !job && !archived && !spontaneous },
    ...jobs.map((item) => ({
      id: item.id,
      label: item.title,
      href: `/recruiter/candidates?poste=${item.id}`,
      current: job?.id === item.id,
    })),
    { id: "spontanees", label: "Candidatures spontanées", href: "/recruiter/candidates?filtre=spontanees", current: spontaneous },
    { id: "archives", label: "Archivés", href: "/recruiter/candidates?filtre=archives", current: archived },
  ];

  return (
    <div className="space-y-4">
      <nav aria-label="Filtrer les candidats" className="flex flex-wrap gap-2">
        {filters.map((filter) => (
          <Link
            key={filter.id}
            href={filter.href}
            aria-current={filter.current ? "page" : undefined}
            className={cn(
              "max-w-56 truncate rounded-full border px-3 py-1 text-sm transition-colors pointer-coarse:py-2",
              filter.current ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:text-foreground",
            )}
          >
            {filter.label}
          </Link>
        ))}
      </nav>
      <Suspense key={job?.id ?? filtre ?? "tous"} fallback={<BoardSkeleton />}>
        {archived ? (
          <Archived agencyId={agency.id} />
        ) : spontaneous ? (
          <CandidateBoard cards={await loadBoard(agency.id, null)} job={null} />
        ) : job ? (
          <CandidateBoard cards={await loadBoard(agency.id, job.id)} job={{ id: job.id, open: job.status === "open" }} />
        ) : (
          <CandidateBoard cards={await loadBoard(agency.id, "all")} job={null} allJobs />
        )}
      </Suspense>
    </div>
  );
}

async function Archived({ agencyId }: { agencyId: string }) {
  const candidates = await loadCandidates(agencyId, { archived: true });
  if (candidates.length) return <CandidateTable key="archives" candidates={candidates} />;
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <UsersIcon />
        </EmptyMedia>
        <EmptyTitle>Aucun candidat archivé</EmptyTitle>
        <EmptyDescription>Archivez un candidat depuis sa fiche pour le retirer des listes sans l’effacer.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Link href="/recruiter/candidates" className="text-sm underline underline-offset-4">
          Voir tous les candidats
        </Link>
      </EmptyContent>
    </Empty>
  );
}
