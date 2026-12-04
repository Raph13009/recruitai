import { Suspense } from "react";
import Link from "next/link";
import { ContactForm } from "@/components/site/contact-form";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata = {
  title: "Contact & devis",
  description: "Contactez Siveva ou demandez un devis pour déployer les entretiens IA dans votre agence.",
};

export default function ContactPage({ searchParams }: PageProps<"/contact">) {
  return (
    <div className="flex min-h-svh flex-col font-grotesk">
      <SiteHeader />
      <main className="flex-1">
        <section className="mx-auto w-full max-w-7xl px-6 py-14 sm:px-8 sm:py-20 lg:grid lg:grid-cols-[1fr_1.1fr] lg:gap-16 lg:py-24">
          <div className="max-w-xl">
            <p className="eyebrow">Contact</p>
            <h1 className="headline mt-4 text-[clamp(2.6rem,5vw,4rem)] text-foreground/90">
              Parlons de vos recrutements.
            </h1>
            <p className="mt-5 text-lg leading-relaxed text-muted-foreground">
              Une question, un volume à absorber, un devis pour votre agence : décrivez votre contexte, on vous
              répond rapidement.
            </p>
            <ul className="mt-8 space-y-3 text-[15px] text-muted-foreground">
              <li>Déploiement pour agences d’intérim et cabinets.</li>
              <li>Entretiens en volume, compte rendu factuel, sans score.</li>
              <li>
                Ou écrivez directement à{" "}
                <a
                  href="mailto:raphaellevy027@gmail.com"
                  className="font-medium text-primary underline-offset-2 hover:underline"
                >
                  raphaellevy027@gmail.com
                </a>
                .
              </li>
            </ul>
            <p className="mt-10 text-sm text-muted-foreground">
              Déjà client ?{" "}
              <Link href="/login" className="font-medium text-primary underline-offset-2 hover:underline">
                Connexion à l’espace recruteur
              </Link>
            </p>
          </div>
          <div className="mt-12 rounded-3xl bg-card p-6 ring-1 ring-border sm:p-8 lg:mt-0">
            <Suspense fallback={<Skeleton className="h-96 w-full rounded-2xl" />}>
              <ContactFormLauncher searchParams={searchParams} />
            </Suspense>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

async function ContactFormLauncher({ searchParams }: Pick<PageProps<"/contact">, "searchParams">) {
  const params = await searchParams;
  const defaultKind = params.devis !== undefined ? "devis" : "contact";
  return <ContactForm defaultKind={defaultKind} />;
}
