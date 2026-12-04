import Link from "next/link";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";

export const metadata = {
  title: "Mentions légales",
  description: "Mentions légales du site Siveva (siveva.com).",
};

/** Faits déjà publics sur le site uniquement. Raison sociale / SIRET / hébergeur : A-CONFIRMER. */
export default function MentionsLegalesPage() {
  return (
    <div className="flex min-h-svh flex-col font-grotesk">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-20 pt-10 sm:px-6">
        <p className="eyebrow">Légal</p>
        <h1 className="headline mt-4 text-[clamp(2.5rem,6vw,3.75rem)] text-foreground/90">Mentions légales</h1>
        <p className="mt-4 text-lg text-muted-foreground">Informations relatives au site siveva.com.</p>

        <div className="mt-12 space-y-10 leading-relaxed text-muted-foreground">
          <section>
            <h2 className="text-xl font-semibold text-foreground">Éditeur</h2>
            <p className="mt-3">
              Le site <a href="https://siveva.com">siveva.com</a> est édité par Siveva. Contact :{" "}
              <a href="mailto:raphaellevy027@gmail.com" className="text-primary underline-offset-2 hover:underline">
                raphaellevy027@gmail.com
              </a>{" "}
              ou via le <Link href="/contact">formulaire de contact</Link>.
            </p>
          </section>
          <section>
            <h2 className="text-xl font-semibold text-foreground">Données personnelles</h2>
            <p className="mt-3">
              Le fonctionnement du produit et ce qui est conservé pendant un entretien sont décrits sur la page{" "}
              <Link href="/confidentialite" className="text-primary underline-offset-2 hover:underline">
                Données et confidentialité
              </Link>
              .
            </p>
          </section>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
