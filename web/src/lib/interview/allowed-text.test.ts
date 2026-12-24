import { describe, expect, it } from "vitest";
import { allowedText } from "@/lib/interview/allowed-text";

describe("allowedText", () => {
  it.each([
    // Emotions, personality, body and voice
    "Le candidat semble stressé.", "Il paraît sincère.", "Elle est timide.", "Il fait preuve de leadership.",
    "Il a l’air confiant.", "Son visage se ferme.", "Son accent est marqué.", "Il parle avec un accent.",
    "Il semble hésitant et peu convaincant.",
    // Private life
    "Il évoque sa santé.", "Elle est enceinte.", "Il parle de ses enfants.", "Elle a deux enfants", "Il est père de famille.",
    "Il est marié.", "Elle a été en congé maternité.", "Il a 52 ans.", "Il a 52 ans et habite Lyon.", "Le candidat ment.", "Il est d'origine marocaine.",
    "Elle est de nationalité algérienne.", "Il a eu un cancer en 2022.", "Il a fait un burn-out", "Il a souffert de dépression.",
    "Elle a un handicap reconnu.",
    // Decision
    "Nous recommandons ce profil.", "Je le recommande.", "C'est un excellent candidat.", "Candidature à retenir.",
    "Profil à privilégier.", "Il correspond parfaitement au poste.", "Il convient au poste et devrait être retenu.",
    "Note globale : satisfaisante.", "Note : 8/10.",
    // The candidate is free not to ask anything
    "Il n'a posé aucune question.", "Il n'a pas posé de questions.", "Il n'a pas de question.",
  ])("removes « %s »", (sentence) => {
    expect(allowedText(sentence)).toBe("");
    expect(allowedText(`Il a trois ans d'expérience. ${sentence}`)).toBe("Il a trois ans d'expérience.");
  });

  it.each([
    "Il prépare des tableaux croisés dynamiques.", "Il vérifie la sincérité des comptes.",
    "Il a travaillé dans le secteur de la santé.", "Il a trois ans d'expérience au regard des deux demandés.",
    "Son manager l'a remplacé en lui confiant les paies.", "Il est disponible le 12/10/2026.",
    "Elle a été recommandée par un ancien collègue.", "Il accepte 35 heures sur 5 jours.",
    "Il se dit à l'aise avec Excel et suit la balance âgée chaque mois sur Sage.",
    "Il suit la balance âgée de 200 clients.", "Il est disponible à partir du 05/10.",
    "Il a travaillé en 4/5 pendant un an.", "Elle a obtenu son DCG avec 14/20.",
    "Il calcule les montants à retenir à la source.", "Il repère les écritures à rejeter lors du rapprochement.",
    "Il gérait 12 postes à recruter par mois.", "Elle traite les dossiers d'arrêt maladie et les IJSS dans la paie.",
    "Il déclare les salariés RQTH dans la DOETH.", "Il vérifie chaque facture et son origine.",
    "Il relance chaque créance selon son âge.", "Il est diplômé de l'Institut catholique de Paris.",
    "Il a animé des formations sur le leadership.", "Il décrit une équipe assez dynamique.",
    "Il ne laisse aucune question en suspens.", "Il a 5 ans d'expérience.", "Il a 20 ans d'expérience en paie.", "Il prépare une note de 10/12 pages.",
    "Il gère les congés maternité en paie.",
    "Il met l'accent sur les délais.", "Il a géré la personnalité morale de deux sociétés.",
  ])("keeps « %s »", (sentence) => {
    expect(allowedText(sentence)).toBe(sentence);
  });
});
