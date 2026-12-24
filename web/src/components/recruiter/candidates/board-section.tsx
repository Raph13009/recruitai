import { CandidateBoard } from "@/components/recruiter/candidates/candidate-board";
import { Skeleton } from "@/components/ui/skeleton";
import { loadBoard } from "@/lib/ats/queries";
import { requireRecruiter } from "@/lib/auth/dal";

/** « Candidats » on a job page. */
export async function JobCandidates({ job }: { job: { id: string; open: boolean } }) {
  const { agency } = await requireRecruiter();
  return <CandidateBoard cards={await loadBoard(agency.id, job.id)} job={job} />;
}

export function BoardSkeleton() {
  return (
    <div aria-hidden className="space-y-4">
      <Skeleton className="h-8 w-48" />
      <div className="grid gap-2.5 overflow-hidden sm:grid-cols-3 xl:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-56 rounded-xl max-sm:nth-[n+2]:hidden sm:max-xl:nth-[n+4]:hidden" />
        ))}
      </div>
    </div>
  );
}
