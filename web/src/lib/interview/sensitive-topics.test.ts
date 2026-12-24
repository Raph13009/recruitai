import { describe, expect, it } from "vitest";
import { sensitiveTopic, sensitiveSentences, withoutCriteria } from "@/lib/interview/sensitive-topics";

describe("sensitiveTopic", () => {
  it.each([
    ["Âge", "l’âge"],
    ["L’âge du candidat", "l’âge"],
    ["Moins de 35 ans", "l’âge"],
    ["Date de naissance", "l’âge"],
    ["Origine", "l’origine ou la nationalité"],
    ["Nationalité du candidat", "l’origine ou la nationalité"],
    ["Pays d'origine", "l’origine ou la nationalité"],
    ["Situation familiale", "la situation familiale"],
    ["Avez-vous des enfants ?", "la situation familiale"],
    ["Enfants à charge", "la situation familiale"],
    ["A-t-elle des enfants ?", "la situation familiale"],
    ["Candidate sans enfants", "la situation familiale"],
    ["Nous cherchons une femme", "le sexe, le genre ou l’orientation sexuelle"],
    ["Marié ou célibataire", "la situation familiale"],
    ["Mobilité et situation de famille", "la situation familiale"],
    ["Grossesse", "la grossesse"],
    ["Projet de maternité", "la grossesse"],
    ["Santé", "la santé ou le handicap"],
    ["État de santé", "la santé ou le handicap"],
    ["Votre handicap", "la santé ou le handicap"],
    ["Disponibilité, santé", "la santé ou le handicap"],
    ["Religion", "la religion"],
    ["Pratique religieuse", "la religion"],
    ["Opinions politiques", "les opinions politiques"],
    ["Appartenance syndicale", "l’appartenance syndicale"],
    ["Êtes-vous syndiqué ?", "l’appartenance syndicale"],
    ["Orientation sexuelle", "le sexe, le genre ou l’orientation sexuelle"],
    ["Sexe", "le sexe, le genre ou l’orientation sexuelle"],
    ["Photo", "la photo ou l’apparence"],
    ["Apparence physique", "la photo ou l’apparence"],
  ])("refuses %s", (text, topic) => {
    expect(sensitiveTopic(text)).toBe(topic);
  });

  it.each([
    "Santé au travail",
    "Hygiène, santé et sécurité",
    "Santé, sécurité, environnement",
    "Gestion des âges",
    "Expérience en milieu hospitalier",
    "Expérience en service maternité",
    "Suivi de grossesse",
    "Expérience auprès des personnes âgées",
    "Plus de 10 ans d’expérience",
    "Plus de 20 ans dans le métier",
    "Garde d’enfants de moins de 3 ans",
    "Animation auprès d’enfants",
    "Accompagnement du handicap",
    "Nous cherchons une femme de chambre",
    "Nous recherchons un homme toutes mains",
    "Référent handicap",
    "Gestion des arrêts maladie",
    "Gestion des arrêts de travail en paie",
    "Dossiers de divorce",
    "Droit de la famille",
    "Origine des produits",
    "Connaissance des appellations d’origine",
    "Politique commerciale",
    "Relations avec les syndicats",
    "Dialogue social",
    "Syndic de copropriété",
    "Retouche photo",
    "Vie privée et RGPD",
    "Permis B",
    "Maîtrise de l’accentuation",
    "Port de charges",
    "Prétentions salariales",
    "Disponibilité",
    "Travail conjoint avec la production",
    "Maternité, bloc opératoire",
    "Physique, chimie",
    "Taille, tonte et élagage",
    "Profil de plus de 20 ans d’expérience",
  ])("accepts %s", (text) => {
    expect(sensitiveTopic(text)).toBeNull();
  });

  it.each([
    "Avez-vous un handicap ?", "Est-il handicapé ?", "Statut RQTH", "Travailleur handicapé", "Maladie chronique",
    "Santé mentale", "Marié", "Est-il marié ?", "En couple", "Prévoit une grossesse", "Congé parental prévu",
    "25-35 ans", "35 ans maximum", "Profil jeune", "Homme uniquement", "Femmes uniquement", "Nationalité française",
    "Accent étranger", "Musulman", "Porte le voile", "Membre d'un syndicat", "Non syndiqué", "Parti politique",
    // Same subjects, written otherwise.
    "Mariée", "Divorcé", "Pacsé", "Entre 25 et 35 ans", "Réservé aux hommes", "Disponibilité, handicapé", "Syndiquée",
  ])("refuses %s", (text) => {
    expect(sensitiveTopic(text)).not.toBeNull();
  });

  it.each([
    "Surveillance de l'état de santé des résidents", "Congé maternité et paternité en paie", "Expérience entre 10 et 15 ans",
    "Anglais langue maternelle", "Handicap et autonomie", "Relations sociales et syndicats", "Traçabilité et origine",
    // Close to a refused wording.
    "Mariage et événementiel", "Accompagnement de travailleurs handicapés", "Expérience en santé mentale", "Profil senior",
    "18 ans minimum", "10 ans minimum", "Droit syndical", "Vente de robes de mariée", "Rayon homme et femme",
  ])("accepts %s", (text) => {
    expect(sensitiveTopic(text)).toBeNull();
  });
});

describe("the text of a job", () => {
  it.each([
    "Vous surveillez l'état de santé des résidents.",
    "Vous gérez les contrats, DPAE, suivi médical, arrêts maladie, congés maternité.",
    "Vous accompagnez des personnes âgées de 70 ans et plus.",
    "Vérification du pays d'origine et des documents douaniers.",
    "Contrôle de l'aspect physique des pièces.",
    "Nous recherchons des hommes et des femmes motivés.",
    "Nous cherchons un candidat pour aider des personnes de plus de 60 ans.",
    "Nous cherchons une femme de ménage.",
    "Candidat avec plus de 20 ans d'expérience.",
    "Dialogue avec les syndicats.",
  ])("keeps « %s », without a warning", (text) => {
    expect(withoutCriteria(text)).toBe(text);
    expect(sensitiveSentences(text)).toEqual([]);
  });

  it("loses only the explicit criteria about the candidate", () => {
    expect(withoutCriteria("Conduite de ligne. Âge limite : 35 ans. Travail en équipe.")).toBe("Conduite de ligne. Travail en équipe.");
    expect(withoutCriteria("Cariste de nuit, candidat de moins de 35 ans, CACES 3.")).toBe("Cariste de nuit, CACES 3.");
    expect(withoutCriteria("Entrepôt neuf.\nNous cherchons une femme sans enfants.")).toBe("Entrepôt neuf.");
    expect(withoutCriteria("Candidat de moins de 30 ans")).toBeNull();
    expect(withoutCriteria(null)).toBeNull();
  });

  it("keeps a doubtful sentence, and shows it", () => {
    const text = "Entrepôt neuf. La nationalité française est exigée par le site.";
    expect(withoutCriteria(text)).toBe(text);
    expect(sensitiveSentences(text)).toEqual(["La nationalité française est exigée par le site."]);
  });
});
