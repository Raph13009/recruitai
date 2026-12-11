import { Badge } from "@/components/ui/badge";
import type { SupportTicket, SupportTicketCategory } from "@/lib/db/types";

const CATEGORY_LABEL: Record<SupportTicketCategory, string> = {
  bug: "Bug",
  access: "Accès",
  question: "Question",
  other: "Autre",
};

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const yyyy = d.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function SupportTicketList({ tickets }: { tickets: SupportTicket[] }) {
  if (tickets.length === 0) {
    return (
      <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
        Aucun ticket pour le moment. Décrivez un bug ou une question ci-dessus.
      </p>
    );
  }

  return (
    <ul className="divide-y rounded-xl border">
      {tickets.map((ticket) => (
        <li key={ticket.id} className="space-y-2 px-4 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={ticket.status === "open" ? "default" : "secondary"}>
              {ticket.status === "open" ? "Ouvert" : "Fermé"}
            </Badge>
            <Badge variant="outline">{CATEGORY_LABEL[ticket.category]}</Badge>
            <span className="text-xs text-muted-foreground">{formatDate(ticket.created_at)}</span>
          </div>
          <p className="font-medium">{ticket.subject}</p>
          <p className="whitespace-pre-wrap text-sm text-muted-foreground">{ticket.message}</p>
          {ticket.status === "closed" && ticket.closure_message && (
            <div className="rounded-lg bg-muted/60 px-3 py-2 text-sm">
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Réponse support
              </p>
              <p className="whitespace-pre-wrap">{ticket.closure_message}</p>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
