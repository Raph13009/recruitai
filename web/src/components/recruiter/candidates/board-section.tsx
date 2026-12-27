import { Skeleton } from "@/components/ui/skeleton";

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
