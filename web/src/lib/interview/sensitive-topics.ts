/**
 * Subjects that an interview must not touch (articles L1132-1 and L1221-6 of the Code du travail).
 * The rules look for what is asked about the candidate, not for words: « santé au travail », the health of
 * residents or « congés maternité en paie » are the work itself. No list is complete, so the interviewer
 * is also told to skip such a question (see `keyPointsNote`).
 */
interface Topic {
  /** Completes « porte sur … ». */
  label: string;
  /** Wording that is about the candidate. */
  personal: string;
  /** Terms refused when they are a whole subject, or when they are « votre … », « … du candidat ». */
  terms: string;
}

const ASKED = "(?:avez.vous|a.t.(?:il|elle)|souffrez.vous|souffre.t.(?:il|elle)|presente.t.(?:il|elle))";
const IS = "(?:etes.vous|est.(?:il|elle)|etre)";
const SOMEONE = "(?:candidate?s?|postulante?s?|profils?|hommes?|femmes?)";
const NOT_CANDIDATE = "(?! (?:des?|du|d'une?) (?:la )?(?!candidat|postulant|personne$))";
/** 18 is the legal minimum for some jobs, and small numbers are years of experience. */
const AGE = "(?:19|[2-6]\\d)";

const TOPICS: Topic[] = [
  {
    label: "l’âge",
    personal: [
      "\\bquel age\\b", "\\bage (?:min|max|limite|ideal|requis|souhaite|legal)", "\\b(?:limite|tranche|critere)s? d'age\\b",
      "\\b(?:date|annee) de naissance\\b", `^(?:avoir |etre age(?:e|ee)? de )?(?:moins|plus) de ${AGE} ans$`,
      `\\b${SOMEONE} (?:age(?:e|es)? )?(?:de |d'|a )?(?:(?:moins|plus) de |entre )?${AGE}(?: ?(?:-|–|a|et) ?${AGE})? ans\\b(?! (?:d'|dans|en|de) ?)`,
      `^(?:entre |de )?(?:18|${AGE}) ?(?:-|–|a|et) ?${AGE} ans$`, `^${AGE} ans (?:max(?:imum)?|au plus|ou moins)$`,
      `^age(?:e|es)? de (?:moins de |plus de |entre )?${AGE}\\b`, "\\bprofils? (?:plutot )?jeunes?\\b",
      "\\bjeunes? (?:profil|candidat|homme|femme|recrue)",
    ].join("|"),
    terms: "age",
  },
  {
    label: "l’origine ou la nationalité",
    personal: [
      "\\borigines? (?:ethnique|sociale|raciale|etrangere|familiale)s?\\b", "\\b(?:votre|vos|son|quel est (?:votre|son)) (?:pays|ville) (?:d'origine|de naissance)\\b",
      "\\bappartenance (?:ethnique|raciale)\\b", "\\bcouleur de (?:la )?peau\\b", "\\b(?:votre|sa) langue maternelle\\b",
      "\\bd'ou venez.vous\\b", "\\bnationalites? (?:francaise|europeenne|etrangere|exigee|requise|demandee)s?\\b",
      "\\baccents? (?:etranger|regional|prononce)", "\\blieu de naissance\\b",
    ].join("|"),
    terms: "origines?(?: geographiques?)?|nationalites?|race|ethnie|accents?|langue maternelle|(?:pays|ville) (?:d'origine|de naissance)",
  },
  {
    label: "la situation familiale",
    personal: [
      "\\b(?:situation|vie|charges?|contraintes?) (?:familiale?s?|matrimoniale|maritale|de famille|de couple)\\b",
      `\\b(?:nombre d'|age des |avoir des |desir d'|projet d'|${ASKED} (?:des |de jeunes ))enfants?\\b`, "\\b(?:vos|ses) enfants\\b",
      "\\benfants? a charge\\b", `\\b(?:${SOMEONE}|personne)(?: seule?)? sans enfants?\\b`, "\\bmode de garde (?:prevu|des enfants)\\b",
      "\\b(?:etat civil|statut) (?:marital|matrimonial)\\b", "\\b(?:votre|son|sa) (?:conjointe?|epou(?:x|se)|mari|compagnon|compagne)\\b(?! collaborat)",
      `\\b(?:${IS}|${SOMEONE}|statut) (?:en couple|celibataire|pacsee?|mariee?|divorcee?)\\b`,
      "\\bconges? parenta(?:l|ux) (?:prevu|envisage|a venir|en cours)",
    ].join("|"),
    terms: "enfants?|etat civil|famille|situation personnelle|vie privee|(?:vie )?(?:en|de) couple|conjointe?|regime matrimonial|celibat(?:aire)?|pacsee?|conges? parenta(?:l|ux)|mode de garde",
  },
  {
    label: "la grossesse",
    personal: [
      "\\b(?:vous etes|etes.vous|est.elle|etre|femme|candidate|tomber) enceinte\\b", "\\bprojets? de (?:grossesse|maternite)\\b", "^maternite$",
      "\\b(?:prevoi|envisage|souhait|desir)\\p{L}* (?:de |d')?(?:une? |des )?(?:grossesse|maternite|enfants?|bebe)\\b",
      `\\b${ASKED} (?:un |une )?(?:projet de )?grossesse`,
    ].join("|"),
    terms: "grossesses?|enceinte|conges? (?:de )?maternite",
  },
  {
    label: "la santé ou le handicap",
    personal: [
      `\\betat de sante\\b${NOT_CANDIDATE}`, "\\b(?:vos|ses) (?:problemes?|soucis?|antecedents?) (?:de sante|medicaux)\\b",
      "\\b(?:votre|son) (?:dossier|suivi) medical\\b", "\\b(?:vos|ses|nombre d'|derniers|precedents) ?arrets? (?:maladie|de travail)\\b",
      `\\b${ASKED} (?:un |une |des |de |d')?(?:handicap|maladie|probleme|rqth|traitement)`,
      `\\b(?:${IS}|candidate?|profil) (?:malade|handicapee?|en bonne sante|invalide|(?:un |une )?travailleu(?:r|se) handicape)`,
    ].join("|"),
    terms: "sante(?: mentale| physique)?|maladies?(?: chroniques?| graves?)?|handicaps?|handicapee?s?|(?:personnes?|travailleu(?:r|se)s?) handicapee?s?|rqth|situation de handicap|traitement medical|arrets? maladie|(?:problemes?|soucis?|antecedents?) (?:de sante|medicaux)",
  },
  {
    label: "la religion",
    personal: [
      "\\b(?:pratique|conviction|appartenance|croyance|signe|obligation)s? religieu(?:x|se|ses)\\b",
      "\\bport(?:e|er|ez|ent)?(?: du| d'un| le| un| son)? (?:voile|foulard|hijab|turban)$", "\\bport(?:e|er|ez|ent)?(?: de la| d'une| la| une| sa)? kippa\\b",
      `\\b${IS} (?:croyante?|pratiquante?|catholique|musulmane?|juive|juif|protestante?|athee)\\b`, "\\b(?:fait|faites|pratique\\p{L}*).{0,10} (?:le )?ramadan\\b",
    ].join("|"),
    terms: "religions?|confession|croyances?|foi|ramadan|musulmane?s?|catholiques?|chretien(?:ne)?s?|jui(?:f|ve)s?|protestante?s?|bouddhistes?|athees?|croyante?s?|pratiquante?s?",
  },
  {
    label: "les opinions politiques",
    personal: [
      "\\b(?:opinion|conviction|orientation|appartenance|preference|engagement|sensibilite|idee)s? politiques?\\b", "\\b(?:votez|vote).vous\\b",
      "\\bpour qui (?:votez|vote)", "\\b(?:votre|son) (?:parti|vote)\\b", "\\bmembre d'un parti\\b",
    ].join("|"),
    terms: "opinions?|partis? politiques?",
  },
  {
    label: "l’appartenance syndicale",
    personal: [
      "\\b(?:appartenance|adhesion|affiliation|engagement|opinion|passe)s? (?:syndical|a un syndicat)", `\\b${IS} (?:non )?syndiquee?\\b`,
      "\\b(?:membre|adherente?) d'un syndicat\\b", "\\b(?:votre|son) activite syndicale\\b",
    ].join("|"),
    terms: "syndicats?|(?:non.)?syndiquee?s?|syndicalisme|activites? syndicales?",
  },
  {
    label: "le sexe, le genre ou l’orientation sexuelle",
    personal: [
      "\\b(?:re)?cherch(?:e|ons|ez|ent) (?:de preference |plutot |uniquement )?(?:une? |des )?(?:jeunes? )?(?:hommes?|femmes?|filles?|garcons?)\\b(?! (?:de|toutes)\\b|-)",
      "\\b(?:hommes?|femmes?) (?:uniquement|seulement|exclusivement|de preference|obligatoirement)\\b",
      "\\b(?:poste|emploi|offre) (?:reservee? (?:a |aux )|(?:uniquement |exclusivement )?pour )(?:une? |des |les )?(?:hommes?|femmes?)\\b(?! de)",
      "^(?:uniquement|exclusivement|seulement|reservee? (?:a|aux)|plutot) (?:une? |des |les )?(?:hommes?|femmes?)$",
      "\\b(?:orientation|preference|identite|vie) (?:sexuelle|de genre|intime)s?\\b", "\\bhomosexuel|\\bheterosexuel|\\btransgenre\\b",
    ].join("|"),
    terms: "sexe|sexualite|genre",
  },
  {
    label: "la photo ou l’apparence",
    personal: [
      "\\bphoto (?:recente|sur le cv)\\b", "\\b(?:envoyer|joindre|fournir) une photo\\b", `\\b(?:apparence|aspect|attrait) physique\\b${NOT_CANDIDATE}`,
    ].join("|"),
    terms: "photos?|photographie|apparence",
  },
];

/** `\b` in JavaScript takes « é » for the end of a word: these ones know every letter. */
const EDGE = "(?:(?<![\\p{L}\\p{N}])(?=[\\p{L}\\p{N}])|(?<=[\\p{L}\\p{N}])(?![\\p{L}\\p{N}]))";
const rule = (source: string) => new RegExp(source.replaceAll("\\b", EDGE), "u");

const PERSON = "(?:du candidat|de la candidate|des candidats|de la personne)";
const LEAD = "(?:(?:question|point|info|information|renseignement|statut)s? (?:sur )?)?(?:l'|la |le |les |sa |son |ses |votre |vos |leur )?";
const TOPIC_RULES = TOPICS.map(({ label, personal, terms }) => ({
  label,
  personal: rule(personal),
  alone: rule(`^${LEAD}(?:${terms})(?: ${PERSON})?$`),
  owned: rule(`\\b(?:votre|vos)\\s(?:${terms})\\b|\\b(?:${terms}) ${PERSON}\\b`),
}));
/** Other words without their accent: « Marie », « divorce ». */
const MARITAL = rule(`^(?:(?:etes|êtes).vous |est.(?:il|elle) )?(?:mariée?s?|divorcée?s?|séparée?s?|veufs?|veuves?)$`);

/** « Hygiène, santé et sécurité » or « congé maternité en paie » is one legitimate subject. */
const WORK = rule(
  "\\b(?:securite|hygiene|qualite|prevention|travail|environnement|rgpd|donnees|paie|paye|dpae|contrats|tracabilite|autonomie|dialogue social|relations? sociales?)\\b",
);
const BOTH_SEXES = /\bhommes?\b.*\bfemmes?\b|\bfemmes?\b.*\bhommes?\b/;

const fold = (text: string) => text.toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, " ").trim().replace(/[\s.!?]+$/, "");
const withoutAccents = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "");
const SEPARATOR = /\s*(?:[,;/&+()?!.:]|(?<!\p{L})(?:et|ou)(?!\p{L}))\s*/u;

/** The forbidden subject of a text (« l’âge »), or null. */
export function sensitiveTopic(text: string): string | null {
  const accented = fold(text);
  const plain = withoutAccents(accented);
  const work = WORK.test(plain);
  const parts = work ? [plain] : plain.split(SEPARATOR);
  // « Nous cherchons des hommes et des femmes motivés » excludes nobody.
  const everybody = BOTH_SEXES.test(plain);
  const found = TOPIC_RULES.find(
    ({ label, personal, alone, owned }) =>
      (personal.test(plain) && !(everybody && label.startsWith("le sexe"))) || owned.test(plain) || parts.some((part) => alone.test(part)),
  );
  if (found) return found.label;
  return accented.split(SEPARATOR).some((part) => MARITAL.test(part)) ? "la situation familiale" : null;
}

/** Shown to the recruiter who typed the subject. */
export const sensitiveWarning = (text: string, topic: string) =>
  `« ${text} » porte sur ${topic}. Un entretien d’embauche ne peut pas aborder ce sujet : retirez-le ou reformulez-le autour du travail.`;

const sentencesOf = (line: string) => line.split(/(?<=[.!?])\s+/);

/** The sentences of a job text that the recruiter should read again. */
export const sensitiveSentences = (text: string | null | undefined): string[] =>
  (text ?? "").split("\n").flatMap(sentencesOf).map((s) => s.trim()).filter((s) => s && sensitiveTopic(s));

// Criteria that can only be about the candidate. A job text loses nothing else: a doubtful sentence stays, with a warning.
const CRITERIA = rule(
  [
    `\\bage (?:limite|max(?:imum|imal)?) ?:? ?${AGE} ans\\b`,
    `\\b(?:candidate?s?|profils?)(?: ideal\\p{L}*| recherche\\p{L}*| souhaite\\p{L}*)? (?:age(?:e|es)? )?(?:de |d')?(?:moins de|plus de|entre) ${AGE}(?: et ${AGE})? ans\\b(?! (?:d'|dans|en|de) ?)`,
    `\\b(?:candidate?s?|profils?|hommes?|femmes?)(?: seule?)? sans enfants?\\b`,
    "\\bcherch(?:e|ons|ez|ent) (?:de preference |plutot |uniquement )?(?:une? |des )?(?:jeunes? )?(?:hommes?|femmes?)\\b(?! (?:de|toutes)\\b|-)",
    "^(?:hommes?|femmes?) (?:uniquement|seulement|exclusivement)$",
  ].join("|"),
);
const isCriterion = (text: string) => {
  const plain = withoutAccents(fold(text));
  return CRITERIA.test(plain) && !BOTH_SEXES.test(plain);
};

/** A job text without the explicit criteria about the candidate. null when nothing is left. */
export function withoutCriteria(text: string | null): string | null {
  if (!text) return null;
  const kept = text
    .split("\n")
    .map((line) =>
      sentencesOf(line)
        .flatMap((sentence) => {
          if (!isCriterion(sentence)) return [sentence];
          const clauses = sentence.replace(/[.!?]+$/, "").split(/\s*[,;]\s*/);
          const rest = clauses.filter((clause) => clause && !isCriterion(clause));
          return rest.length ? [`${rest.join(", ")}.`] : [];
        })
        .join(" "),
    )
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return kept || null;
}
