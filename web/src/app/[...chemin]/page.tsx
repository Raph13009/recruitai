import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SeoArticle } from "@/components/seo-article";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { seoMetadata, seoPage, seoPages } from "@/lib/seo-playbook";

// Pages from seo/pages/*.md. Site routes (/, /contact, …) take precedence.
// No `dynamicParams` — incompatible with nextConfig.cacheComponents (Next 16).
export function generateStaticParams() {
  return seoPages().map((page) => ({ chemin: page.segments }));
}

type Props = { params: Promise<{ chemin: string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = seoPage((await params).chemin);
  return page ? seoMetadata(page) : {};
}

export default async function PlaybookPage({ params }: Props) {
  const page = seoPage((await params).chemin);
  if (!page) notFound();
  return (
    <div className="flex min-h-svh flex-col font-grotesk">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-14 sm:px-8 sm:py-20">
        <SeoArticle page={page} />
      </main>
      <SiteFooter />
    </div>
  );
}
