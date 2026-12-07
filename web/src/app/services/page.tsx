import type { Metadata } from "next";
import Link from "next/link";
import styles from "@/components/seo-article.module.css";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { fiche, hubPath, seoPages, siteUrl } from "@/lib/seo-playbook";

const GROUPS: Array<[string, string]> = [
  ["service", "Nos prestations"],
  ["service_ville", "Près de chez vous"],
  ["public", "Selon votre situation"],
  ["comparaison", "Pour bien choisir"],
];

export function generateMetadata(): Metadata {
  const client = (fiche().client as string | undefined) ?? "";
  return {
    title: { absolute: client ? `Nos services | ${client}` : "Nos services" },
    description: client
      ? `Entretien IA en visio, préqualification et compte rendu factuel — les prestations de ${client}.`
      : undefined,
    alternates: { canonical: (siteUrl() || "") + hubPath() },
  };
}

export default function ServicesHub() {
  const hub = hubPath();
  const pages = seoPages().filter((p) => p.slug.startsWith(hub + "/"));
  const f = fiche();
  const client = (f.client as string | undefined) ?? "";
  const action = f.action as { url?: string; libelle?: string } | undefined;
  const phone = f.telephone as string | undefined;
  const hasGroups = GROUPS.some(([type]) => pages.some((p) => p.type === type));

  return (
    <div className="flex min-h-svh flex-col font-grotesk">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-14 sm:px-8 sm:py-20">
        <section className={styles.hub}>
          <h1>Nos services</h1>
          <p>
            {client
              ? `${client} mène le premier entretien en visio avec une IA. Le détail de chaque service, pour voir ce qui convient à votre agence.`
              : "Le détail de chaque service, pour voir ce qui convient à votre agence."}
          </p>
          {(action?.url || phone) && (
            <p>
              {action?.url && (
                <a className="seo-cta" href={action.url}>
                  {action.libelle ?? "Nous contacter"}
                </a>
              )}{" "}
              {phone && (
                <a className="seo-tel" href={`tel:${phone.replace(/[^\d+]/g, "").replace(/^0/, "+33")}`}>
                  {phone}
                </a>
              )}
            </p>
          )}
          {!hasGroups && (
            <p>
              Les pages de service seront publiées ici, une par une. En attendant,{" "}
              <Link href="/contact?devis">demandez un devis</Link> ou{" "}
              <Link href="/">découvrez le produit</Link>.
            </p>
          )}
          {GROUPS.map(([type, title]) => {
            const group = pages.filter((p) => p.type === type);
            if (!group.length) return null;
            return (
              <div key={type}>
                <h2>{title}</h2>
                <ul>
                  {group.map((p) => (
                    <li key={p.slug}>
                      <Link href={p.slug}>{p.label}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
