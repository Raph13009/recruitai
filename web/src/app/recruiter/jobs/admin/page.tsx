import Link from "next/link";
import { Suspense } from "react";
import { requireSupportAdmin } from "@/lib/auth/dal";
import { listDraftJobsForAdmin } from "@/lib/db";
import { PageBody, PageHeader, PageIntro, PageSkeleton } from "@/components/recruiter/page-header";
import { DraftJobsAdminList } from "@/components/recruiter/draft-jobs-admin-list";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Validation postes" };

export default function JobsAdminPage() {
  return (
    <>
      <PageHeader
        crumbs={[
          { label: "Postes", href: "/recruiter/jobs" },
          { label: "Validation" },
        ]}
      />
      <PageBody className="max-w-3xl">
        <PageIntro
          title="Postes à valider"
          description="Brouillons bêta créés depuis un PDF. Approuvez pour ouvrir aux candidats, ou refusez."
          actions={
            <Button asChild variant="ghost" size="sm">
              <Link href="/recruiter/support/admin">Tickets support</Link>
            </Button>
          }
        />
        <Suspense fallback={<PageSkeleton />}>
          <AdminContent />
        </Suspense>
      </PageBody>
    </>
  );
}

async function AdminContent() {
  await requireSupportAdmin();
  const drafts = await listDraftJobsForAdmin();
  return <DraftJobsAdminList drafts={drafts} />;
}
