import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { UsersIcon } from "lucide-react";
import { AddCandidate } from "@/components/recruiter/candidates/add-candidate";
import { BoardSkeleton } from "@/components/recruiter/candidates/board-section";
import { CandidateBoard } from "@/components/recruiter/candidates/candidate-board";
import { CandidateTable } from "@/components/recruiter/candidates/candidate-table";
import { ImportCvs } from "@/components/recruiter/candidates/import-cvs";
import { PageBody, PageHeader, PageIntro } from "@/components/recruiter/page-header";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { loadBoard, loadCandidates } from "@/lib/ats/queries";
import { requireRecruiter } from "@/lib/auth/dal";
import { candidatesAvailable } from "@/lib/db/ats";
import { cn } from "@/lib/utils";

export const metadata = { title: "Candidats" };

const FILTERS = [
  { id: "tous", label: "Tous", href: "/recruiter/candidates" },
  { id: "spontanees", label: "Candidatures spontanées", href: "/recruiter/candidates?filtre=spontanees" },
  { id: "archives", label: "Archivés", href: "/recruiter/candidates?filtre=archives" },
];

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
  const active = FILTERS.find((filter) => filter.id === params.filtre) ?? FILTERS[0];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Filtrer les candidats" className="flex flex-wrap gap-2">
          {FILTERS.map((filter) => {
            const current = filter === active;
            return (
              <Link
                key={filter.id}
                href={filter.href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "rounded-full border px-3 py-1 text-sm transition-colors pointer-coarse:py-2",
                  current ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:text-foreground",
                )}
              >
                {filter.label}
              </Link>
            );
          })}
        </nav>
        {active.id === "tous" && (
          <div className="flex flex-wrap gap-2">
            <AddCandidate />
            <ImportCvs />
          </div>
        )}
      </div>
      <Suspense key={active.id} fallback={<BoardSkeleton />}>
        {active.id === "spontanees" ? (
          <Spontaneous agencyId={agency.id} />
        ) : (
          <People agencyId={agency.id} archived={active.id === "archives"} />
        )}
      </Suspense>
    </div>
  );
}

async function Spontaneous({ agencyId }: { agencyId: string }) {
  return <CandidateBoard cards={await loadBoard(agencyId, null)} job={null} />;
}

async function People({ agencyId, archived }: { agencyId: string; archived: boolean }) {
  const candidates = await loadCandidates(agencyId, { archived });
  if (candidates.length) return <CandidateTable key={String(archived)} candidates={candidates} />;
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <UsersIcon />
        </EmptyMedia>
        <EmptyTitle>{archived ? "Aucun candidat archivé" : "Aucun candidat"}</EmptyTitle>
        <EmptyDescription>
          {archived
            ? "Archivez un candidat depuis sa fiche pour le retirer des listes sans l’effacer."
            : "Importez des CV ou ajoutez une adresse e-mail pour commencer."}
        </EmptyDescription>
      </EmptyHeader>
      {archived && (
        <EmptyContent>
          <Link href="/recruiter/candidates" className="text-sm underline underline-offset-4">
            Voir tous les candidats
          </Link>
        </EmptyContent>
      )}
    </Empty>
  );
}
