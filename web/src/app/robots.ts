import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/seo-playbook";

export default function robots(): MetadataRoute.Robots {
  const base = siteUrl() || "https://siveva.com";
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/recruiter/", "/interview/", "/invite/", "/api/", "/login", "/signup", "/forgot-password", "/reset-password", "/demo"],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}
