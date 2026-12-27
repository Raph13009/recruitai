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
      "Une analyse du texte par une IA pour aider le recruteur à relire : un résumé, les sujets abordés, les points à vérifier, les contradictions éventuelles, y compris avec le CV quand il y en a un, et une appréciation pour chacun des quatre critères du poste (pertinence métier, précision, exemples concrets, cohérence avec les attendus), avec les citations du candidat.",
      "Les appréciations qu’un recruteur a modifiées et ses notes sur l’entretien.",
      "La civilité, le nom, le prénom et l’e-mail du candidat, saisis par le recruteur pour l’inviter et pour que l’intervieweur le salue correctement.",
    ],
  },
  {
    title: "Candidats et CV",
    body: [
      "L’agence conserve une fiche par candidat : civilité, nom, prénom, e-mail, téléphone, postes concernés et étape du recrutement. Quand elle importe un CV, le fichier est gardé dans un espace privé, avec son contenu professionnel : expériences, formation, compétences et langues.",
      "Le CV est lu par Google (Gemini), qui en extrait ces informations. Siveva ne reprend pas la photo, l’âge, la nationalité, l’adresse ni la situation familiale, même quand le CV les indique. Le fichier d’origine, lui, reste tel que le candidat l’a écrit.",
      "Une IA compare ensuite le contenu professionnel du CV avec la fiche du poste, sans le nom ni les coordonnées. Elle indique une correspondance forte, moyenne ou faible, avec les passages du CV et les points à vérifier. C’est une aide à la lecture : une personne de l’agence décide, et aucun candidat n’est écarté automatiquement.",
      "Après un entretien, si l’agence avait déjà le CV du candidat, l’IA le compare aussi avec ce qui a été dit, toujours sans le nom ni les coordonnées. Elle signale au recruteur les points qui ne concordent pas, par exemple une durée d’expérience différente, avec les mots du candidat et ceux du CV. Elle ne juge pas la sincérité : c’est un point à éclaircir ensemble.",
      "Sans nouveau contact pendant 2 ans, la fiche, les CV, les entretiens, les comptes rendus et les vidéos sont supprimés automatiquement.",
      "Le candidat peut demander à l’agence à consulter, corriger ou supprimer ses données à tout moment. L’agence peut effacer définitivement tout ce qui le concerne depuis son espace.",
    ],
  },
  {
    title: "Ce qui n’est pas conservé",
    body: [
      "Sans l’accord du candidat, l’entretien n’est pas lancé, et ni l’image ni le son ne sont enregistrés. Sans caméra, l’enregistrement ne peut pas commencer.",
      "L’image et le ton de la voix du candidat ne sont jamais analysés : ni visage, ni expression, ni posture, ni émotion, ni personnalité.",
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
      "Le nom et la civilité saisis par l’agence sont transmis au service qui assure l’appel, pour saluer le candidat.",
      "Pendant l’appel, la voix du candidat est envoyée en temps réel à Google (Gemini Live) pour produire les réponses vocales de l’intervieweur.",
      "Quand la visio est assurée par Tavus, la voix du candidat est envoyée en temps réel à Tavus, qui produit les réponses, le visage de l’intervieweur et la transcription.",
      "Après l’appel, le texte de la conversation est envoyé à Google (Gemini) pour préparer le compte rendu et l’analyse, avec le contenu professionnel du CV quand l’agence en a un.",
      "Quand la visio est assurée par LiveAvatar, la voix de l’intervieweur est envoyée à ce service (HeyGen) qui génère la vidéo du visage synchronisé. La voix du candidat n’est pas envoyée à ce service.",
      "Les clés d’accès à ces services restent sur le serveur ; le navigateur ne reçoit que des jetons de courte durée.",
    ],
  },
  {
    title: "Ce que l’IA ne fait pas",
    body: [
      "Elle ne donne pas de note globale, ne classe pas, ne compare pas les candidats, ne recommande personne et ne prend aucune décision. Un recruteur lit l’analyse, peut changer chaque appréciation, et décide.",
      "Elle ne tire aucune conclusion du débit de parole, de la longueur des réponses, des hésitations ou du temps de réflexion. Ces mesures, calculées à partir du texte et des horaires de la transcription, sont montrées au recruteur à titre indicatif et ne comptent dans aucun critère.",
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
