import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";

export const metadata = {
  title: "Données et confidentialité",
  description: "Ce que Siveva conserve, ce qu’il ne conserve pas, et qui y a accès.",
};

const SECTIONS: { title: string; body: string[] }[] = [
  {
    title: "Ce qui est conservé",
    body: [
      "Le texte de la conversation entre le candidat et l’intervieweur IA, et les informations déclarées par le candidat (expérience, disponibilité, créneau, attente salariale, questions), avec ses propres mots.",
      "La vidéo de l’entretien, image et son, seulement si le candidat l’accepte avant l’appel et active sa caméra. Le choix du candidat est conservé avec sa date.",
      "Une analyse du texte pour aider le recruteur à relire : un résumé, les sujets abordés et les points à vérifier, avec les citations du candidat.",
      "Un repère interne choisi par le recruteur pour retrouver l’entretien. Le nom complet n’est pas nécessaire.",
    ],
  },
  {
    title: "Ce qui n’est pas conservé",
    body: [
      "Sans l’accord du candidat, ou sans caméra, ni l’image ni le son de l’entretien ne sont enregistrés. L’entretien se déroule de la même façon.",
      "L’image du candidat n’est jamais analysée : ni visage, ni expression, ni émotion.",
    ],
  },
  {
    title: "Où est la vidéo, et pour combien de temps",
    body: [
      "Les vidéos sont hébergées en France par OVH, dans un espace privé. Seuls les recruteurs de l’agence peuvent les ouvrir.",
      "Une vidéo est supprimée 60 jours après l’entretien au plus tard, et dès que l’agence clôture le poste.",
      "Le candidat peut demander la suppression de sa vidéo à l’agence à tout moment.",
    ],
  },
  {
    title: "Services qui traitent la conversation",
    body: [
      "Pendant l’appel, la voix du candidat est envoyée en temps réel à Google (Gemini Live) pour produire les réponses vocales de l’intervieweur.",
      "Quand la visio est assurée par Tavus, la voix du candidat est envoyée en temps réel à Tavus, qui produit les réponses, le visage de l’intervieweur et la transcription.",
      "Après l’appel, le texte de la conversation est envoyé à Google (Gemini) pour préparer le compte rendu et l’analyse.",
      "Quand la visio est assurée par LiveAvatar, la voix de l’intervieweur est envoyée à ce service (HeyGen) qui génère la vidéo du visage synchronisé. La voix du candidat n’est pas envoyée à ce service.",
      "Les clés d’accès à ces services restent sur le serveur ; le navigateur ne reçoit que des jetons de courte durée.",
    ],
  },
  {
    title: "Ce que l’IA ne fait pas",
    body: [
      "Elle ne note pas, ne classe pas, ne compare pas les candidats et ne prend aucune décision. Les champs de score, de classement et de recommandation sont vides par conception.",
      "Elle ne pose pas de question sur l’âge, l’origine, la santé, la situation familiale ou les papiers.",
      "Elle se présente comme une IA, et le dit si on lui demande.",
    ],
  },
  {
    title: "Accès et suppression",
    body: [
      "Seuls les recruteurs de l’agence qui a envoyé le lien voient le compte rendu.",
      "Un entretien peut être supprimé définitivement depuis l’espace recruteur, transcription et compte rendu compris. Le candidat peut le demander à l’agence.",
    ],
  },
];

export default function PrivacyPage() {
  return (
    <div className="flex min-h-svh flex-col font-grotesk">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-20 pt-10 sm:px-6">
        <p className="eyebrow">Confidentialité</p>
        <h1 className="headline mt-4 text-[clamp(2.5rem,6vw,3.75rem)] text-foreground/90">Vos données, en clair.</h1>
        <p className="mt-4 text-lg text-muted-foreground">
          Ce que Siveva conserve pendant un entretien, ce qu’il ne conserve pas, et qui y a accès.
        </p>
        <div className="mt-12 space-y-10">
          {SECTIONS.map((section) => (
            <section key={section.title}>
              <h2 className="text-xl font-semibold">{section.title}</h2>
              <div className="mt-3 space-y-3 leading-relaxed text-muted-foreground">
                {section.body.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </div>
            </section>
          ))}
        </div>
        <p className="mt-12 rounded-xl border bg-card p-4 text-sm text-muted-foreground">
          Version MVP : cette page décrit le fonctionnement du logiciel. Elle ne remplace pas la politique de
          confidentialité et le registre de traitement que l’agence doit tenir avant un usage avec de vrais candidats.
        </p>
      </main>
      <SiteFooter />
    </div>
  );
}
