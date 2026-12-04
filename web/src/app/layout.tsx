import type { Metadata, Viewport } from "next";
import { Archivo, DM_Sans, Fraunces } from "next/font/google";
import { JsonLd } from "@/components/seo-article";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { businessJsonLd } from "@/lib/seo-playbook";
import "./globals.css";

const dmSans = DM_Sans({ variable: "--font-dm-sans", subsets: ["latin"] });
const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"], axes: ["opsz"] });
const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin"] });

export const metadata: Metadata = {
  title: {
    default: "Entretien IA en recrutement | Compte rendu factuel, sans score | Siveva",
    template: "%s · Siveva",
  },
  description:
    "Entretien IA en recrutement : une IA mène le premier entretien en visio. Compte rendu factuel pour votre équipe. Aucun score, aucune décision automatique.",
  applicationName: "Siveva",
  metadataBase: new URL("https://siveva.com"),
  openGraph: {
    type: "website",
    locale: "fr_FR",
    url: "https://siveva.com",
    siteName: "Siveva",
    title: "Entretien IA en recrutement | Compte rendu factuel, sans score | Siveva",
    description:
      "Entretien IA en recrutement en visio. Compte rendu factuel. Aucun score, aucune décision automatique.",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "Siveva" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Entretien IA en recrutement | Siveva",
    description: "Premier entretien en visio mené par une IA. Compte rendu factuel, sans score.",
    images: ["/og.png"],
  },
  icons: {
    icon: [{ url: "/favicon.ico" }, { url: "/icon.png", type: "image/png" }],
    apple: [{ url: "/apple-icon.png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#f2efe9",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className={`${dmSans.variable} ${fraunces.variable} ${archivo.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <JsonLd data={businessJsonLd()} />
        <TooltipProvider>{children}</TooltipProvider>
        <Toaster position="bottom-right" />
      </body>
    </html>
  );
}
