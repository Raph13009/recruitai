import type { MetadataRoute } from "next";
import { seoSitemap, siteUrl } from "@/lib/seo-playbook";

/** Public indexable URLs. App routes (recruiter, interview, auth) stay out. */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl() || "https://siveva.com";
  const staticPages: MetadataRoute.Sitemap = [
    { url: `${base}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${base}/contact`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${base}/services`, changeFrequency: "weekly", priority: 0.9 },
    { url: `${base}/confidentialite`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${base}/mentions-legales`, changeFrequency: "yearly", priority: 0.3 },
  ];

  return [...staticPages, ...seoSitemap()];
}
