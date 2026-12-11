import Link from "next/link";
import { Suspense } from "react";
import { requireSupportAdmin } from "@/lib/auth/dal";
import { listAllSupportTickets } from "@/lib/db";
import { PageBody, PageHeader, PageIntro, PageSkeleton } from "@/components/recruiter/page-header";
import { SupportAdminList } from "@/components/recruiter/support-admin-list";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Tickets support" };

export default function SupportAdminPage() {
  return (
    <>
      <PageHeader
        crumbs={[
          { label: "Support", href: "/recruiter/support" },
          { label: "Admin" },
        ]}
      />
      <PageBody className="max-w-3xl">
        <PageIntro
          title="Tickets support"
          description="Tous les tickets, avec l’agence d’origine. Fermez-les avec un petit message visible par le recruteur."
          actions={
            <Button asChild variant="ghost" size="sm">
              <Link href="/recruiter/support">Retour</Link>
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
  const tickets = await listAllSupportTickets();
  return <SupportAdminList tickets={tickets} />;
}
