import Link from "next/link";
import { Fragment } from "react";
import { ArrowLeftIcon } from "lucide-react";
import {
  Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export interface Crumb {
  label: string;
  href?: string;
}

/** Nearest parent crumb with a link (for the back arrow on nested pages). */
function parentCrumb(crumbs: Crumb[]): Crumb | null {
  for (let i = crumbs.length - 2; i >= 0; i--) {
    if (crumbs[i]?.href) return crumbs[i]!;
  }
  return null;
}

/** Top bar of every recruiter page: sidebar toggle, back arrow on subpages, breadcrumb. */
export function PageHeader({ crumbs }: { crumbs: Crumb[] }) {
  const back = parentCrumb(crumbs);

  return (
    <header className="no-print sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background/85 px-4 backdrop-blur">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mr-1 data-vertical:h-4 data-vertical:self-auto" />
      {back?.href && (
        <>
          <Link
            href={back.href}
            aria-label={`Retour · ${back.label}`}
            className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ArrowLeftIcon className="size-4" />
          </Link>
          <Separator orientation="vertical" className="mr-1 data-vertical:h-4 data-vertical:self-auto" />
        </>
      )}
      <Breadcrumb className="min-w-0">
        <BreadcrumbList>
          {crumbs.map((crumb, i) => {
            const last = i === crumbs.length - 1;
            return (
              <Fragment key={`${crumb.label}-${i}`}>
                <BreadcrumbItem>
                  {last || !crumb.href ? (
                    <BreadcrumbPage className="max-w-[10rem] truncate sm:max-w-sm">{crumb.label}</BreadcrumbPage>
                  ) : (
                    <BreadcrumbLink asChild>
                      <Link href={crumb.href} className="max-w-[8rem] truncate sm:max-w-[12rem]">
                        {crumb.label}
                      </Link>
                    </BreadcrumbLink>
                  )}
                </BreadcrumbItem>
                {!last && <BreadcrumbSeparator />}
              </Fragment>
            );
          })}
        </BreadcrumbList>
      </Breadcrumb>
    </header>
  );
}

/** Page title block, with optional actions on the right. */
export function PageIntro({
  title,
  description,
  actions,
  children,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="display text-3xl font-semibold leading-tight [overflow-wrap:anywhere] sm:text-4xl">{title}</h1>
        {description && <div className="mt-2 text-muted-foreground">{description}</div>}
        {children}
      </div>
      {actions && <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Content area under the header. */
export function PageBody({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("mx-auto w-full max-w-6xl flex-1 space-y-8 p-4 sm:p-6 lg:p-8", className)}>{children}</div>;
}

export function PageSkeleton() {
  return (
    <div aria-hidden className="space-y-6">
      <Skeleton className="h-10 w-72" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
