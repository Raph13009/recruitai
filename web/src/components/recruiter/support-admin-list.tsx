"use client";

import { useActionState } from "react";
import { Loader2Icon } from "lucide-react";
import { EMPTY_FORM } from "@/app/actions/form-state";
import { closeSupportTicketAction } from "@/app/actions/support";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { SupportTicketAdminRow, SupportTicketCategory } from "@/lib/db/types";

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
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const min = String(d.getUTCMinutes()).padStart(2, "0");
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

function CloseTicketForm({ ticketId }: { ticketId: string }) {
  const [state, action, pending] = useActionState(closeSupportTicketAction, EMPTY_FORM);

  return (
    <form action={action} className="mt-3 space-y-2 border-t pt-3">
      <input type="hidden" name="ticketId" value={ticketId} />
      <label htmlFor={`close-${ticketId}`} className="text-xs font-medium text-muted-foreground">
        Message de clôture (optionnel)
      </label>
      <Textarea
        id={`close-${ticketId}`}
        name="closureMessage"
        rows={2}
        maxLength={1000}
        placeholder="Ex. Corrigé — relancez l’entretien."
      />
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        {pending ? <Loader2Icon className="animate-spin" /> : null}
        Fermer le ticket
      </Button>
    </form>
  );
}

export function SupportAdminList({ tickets }: { tickets: SupportTicketAdminRow[] }) {
  if (tickets.length === 0) {
    return (
      <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
        Aucun ticket pour le moment.
      </p>
    );
  }

  const open = tickets.filter((t) => t.status === "open");
  const closed = tickets.filter((t) => t.status === "closed");

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">
          Ouverts ({open.length})
        </h2>
        {open.length === 0 ? (
          <p className="text-sm text-muted-foreground">Rien en attente.</p>
        ) : (
          <ul className="space-y-3">
            {open.map((ticket) => (
              <li key={ticket.id} className="rounded-xl border px-4 py-4">
                <TicketHeader ticket={ticket} />
                <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{ticket.message}</p>
                <CloseTicketForm ticketId={ticket.id} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {closed.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-medium text-muted-foreground">
            Fermés ({closed.length})
          </h2>
          <ul className="divide-y rounded-xl border">
            {closed.map((ticket) => (
              <li key={ticket.id} className="space-y-2 px-4 py-4">
                <TicketHeader ticket={ticket} />
                <p className="whitespace-pre-wrap text-sm text-muted-foreground">{ticket.message}</p>
                {ticket.closure_message && (
                  <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm">
                    <span className="font-medium">Clôture : </span>
                    {ticket.closure_message}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function TicketHeader({ ticket }: { ticket: SupportTicketAdminRow }) {
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={ticket.status === "open" ? "default" : "secondary"}>
          {ticket.status === "open" ? "Ouvert" : "Fermé"}
        </Badge>
        <Badge variant="outline">{CATEGORY_LABEL[ticket.category]}</Badge>
        <span className="text-xs text-muted-foreground">{formatDate(ticket.created_at)}</span>
      </div>
      <p className="font-medium">{ticket.subject}</p>
      <p className="text-sm">
        <span className="font-medium text-foreground">{ticket.agency_name}</span>
        <span className="text-muted-foreground">
          {" "}
          · {ticket.recruiter_name} ({ticket.recruiter_email})
        </span>
      </p>
    </div>
  );
}
