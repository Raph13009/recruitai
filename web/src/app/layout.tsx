import type { Metadata, Viewport } from "next";
import { Archivo, DM_Sans, Fraunces } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

const dmSans = DM_Sans({ variable: "--font-dm-sans", subsets: ["latin"] });
const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"], axes: ["opsz"] });
const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin"] });

export const metadata: Metadata = {
  title: {
    default: "Siveva · Le premier entretien en visio, mené par une IA",
    template: "%s · Siveva",
  },
  description:
    "Une intervieweuse IA mène le premier entretien en visio, avec un visage et une voix qui réagissent en temps réel. Votre équipe lit un compte rendu factuel. Aucun score, aucune décision automatique.",
  applicationName: "Siveva",
  metadataBase: new URL("https://siveva.com"),
  openGraph: {
    type: "website",
    locale: "fr_FR",
    url: "https://siveva.com",
    siteName: "Siveva",
    title: "Siveva · Le premier entretien en visio, mené par une IA",
    description:
      "Une intervieweuse IA mène le premier entretien en visio. Votre équipe lit un compte rendu factuel. Aucun score, aucune décision automatique.",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "Siveva" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Siveva",
    description: "Le premier entretien en visio, mené par une IA.",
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
        <TooltipProvider>{children}</TooltipProvider>
        <Toaster position="bottom-right" />
      </body>
    </html>
  );
}
