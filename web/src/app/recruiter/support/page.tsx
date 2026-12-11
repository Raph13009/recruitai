import Link from "next/link";
import { Suspense } from "react";
import { isSupportAdmin, requireRecruiter } from "@/lib/auth/dal";
import { listSupportTicketsForRecruiter } from "@/lib/db";
import { PageBody, PageHeader, PageIntro, PageSkeleton } from "@/components/recruiter/page-header";
import { SupportTicketForm } from "@/components/recruiter/support-ticket-form";
import { SupportTicketList } from "@/components/recruiter/support-ticket-list";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata = { title: "Support" };

export default function SupportPage() {
  return (
    <>
      <PageHeader crumbs={[{ label: "Support" }]} />
      <PageBody className="max-w-3xl">
        <PageIntro
          title="Support"
          description="Un bug, un blocage, une question — décrivez-le ici. On reçoit le ticket et on vous répond."
        />
        <Suspense fallback={<PageSkeleton />}>
          <SupportContent />
        </Suspense>
      </PageBody>
    </>
  );
}

async function SupportContent() {
  const recruiter = await requireRecruiter();
  const tickets = await listSupportTicketsForRecruiter(recruiter.id);
  const admin = isSupportAdmin(recruiter);

  return (
    <div className="space-y-6">
      {admin && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/20 bg-primary/5 px-4 py-3">
          <p className="text-sm">Vous êtes admin plateforme — tickets et validation des postes bêta.</p>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="outline">
              <Link href="/recruiter/support/admin">Tickets</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href="/recruiter/jobs/admin">Postes à valider</Link>
            </Button>
          </div>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Nouveau ticket</CardTitle>
          <CardDescription>
            Incluez la page concernée et ce que vous attendiez. Votre agence et votre compte sont
            déjà joints automatiquement.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SupportTicketForm />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Vos tickets</CardTitle>
          <CardDescription>Historique et réponses de clôture.</CardDescription>
        </CardHeader>
        <CardContent>
          <SupportTicketList tickets={tickets} />
        </CardContent>
      </Card>
    </div>
  );
}
