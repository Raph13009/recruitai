import { CalendarXIcon } from "lucide-react";
import { Brand } from "@/components/brand";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

/** The link has expired or was cancelled. Whoever opens it learns neither the job nor the name of the candidate. */
export function ClosedLink() {
  return (
    <div className="flex min-h-svh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center px-4 py-5 sm:px-6">
        <Brand href={null} />
      </header>
      <div className="flex flex-1 items-center justify-center px-6 pb-24">
        <Empty className="max-w-md">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CalendarXIcon />
            </EmptyMedia>
            <EmptyTitle className="display text-2xl font-semibold">Ce lien d’entretien n’est plus valable</EmptyTitle>
            <EmptyDescription>
              Nous vous prions de nous en excuser. Merci de contacter l’agence qui vous a invité : elle pourra vous
              envoyer un nouveau lien.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    </div>
  );
}
