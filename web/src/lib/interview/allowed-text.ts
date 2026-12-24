// Safety net behind the limits of the analysis prompt. The EU AI Act and the GDPR forbid some statements about a
// candidate: a sentence written by the model that makes one is removed. The candidate's own words are never changed.
// Most words also describe a job ("arrêt maladie", "à retenir à la source"), so the patterns need the person as their
// subject. In doubt, the sentence stays.

const PERSON = "(?:il|elle|candidate?|profil|(?:monsieur|madame|m\\.|mme) \\p{L}+)";
const IS = "(?:est|était|semble|semblait|paraît|reste|apparaît|se montre|se sent|a l'air)";
/** "est assez", "semble sérieux et peu". */
const IS_ALSO = `${IS} (?:\\p{L}+ et )?(?:(?:très|plutôt|assez|un peu|peu|trop|bien) )?`;
const HIS = "(?:son|sa|ses)";

const FORBIDDEN = [
  // Emotions, personality, private life said as a quality of the person
  `${PERSON} ${IS_ALSO}(?:${[
    "sincère", "honnête", "confiante?", "dynamique", "motivée?", "hésitante?", "(?:peu )?convaincante?", "émue?", "jeune", "âgée?",
    "handicapée?", "enceinte", "malade", "mariée?", "pacsée?", "célibataire", "divorcée?", "veu(?:f|ve)",
    "musulmane?", "catholique", "chrétien(?:ne)?", "jui(?:f|ve)", "athée", "syndiquée?",
  ].join("|")})`,
  // Emotions, personality, body and voice
  "stressée?", "nerveu(?:x|se)", "nervosité", "anxi(?:eux|euse|été)", "émotions?", "enthousias(?:te|me)",
  // Good faith
  "mensonges?", "mensong(?:er|ère)s?", `${PERSON} (?:ment|mentait|a menti|exagère|a exagéré|enjolive|triche|a triché)`, "malhonnête(?:té)?",
  "mauvaise foi", "cv (?:est |semble |paraît )?(?:faux|falsifié|gonflé|embelli|trompeur)",
  "sa sincérité", `${PERSON} ${IS} à l'aise(?! (?:avec|sur|en|dans))`, "confiance en (?:lui|elle|soi)", "sûre? de (?:lui|elle|soi)",
  "personnalité(?! (?:morale|juridique))", "tempérament", "introvertie?", "introversion", "extravertie?", "extraversion",
  "timid(?:e|ité)", "(?:preuve de|a du|son) leadership", "charism(?:e|atique)", "arrogante?", "empath(?:ie|ique)", "souriante?",
  "son (?:visage|regard|sourire|apparence|accent|intonation|élocution)", "(?:avec|a) un (?:\\p{L}+ )?accent",
  "sa (?:posture|gestuelle|voix)", "langage corporel", "ton de (?:la )?voix",
  // Family, age, origin, religion, opinions
  `${PERSON} (?:a|avait|élève|attend) (?:\\p{L}+|\\d+) enfants?`, "ses enfants", "(?:père|mère) (?:de famille|d'une?|de \\p{L}+ enfants)",
  "(?:son (?:mari|épouse|conjoint)|sa (?:femme|conjointe|famille|situation familiale|grossesse|religion|foi|nationalité))",
  `${PERSON} a (?:1[6-9]|[2-7]\\d) ans(?=[.;!?]|$| et (?!demi))`,
  `(?:malgré|évoque|mentionne|donne|indique|précise|parle de) ${HIS} (?:âge|origines?)`,
  `${PERSON} est (?:d'origine|de nationalité|née? (?:en|au|aux|à))`, "origine ethnique", "opinions? politiques?",
  // Health
  "(?:son handicap|sa (?:maladie|santé))",
  `${PERSON} (?:a|avait|a eu|a fait|a souffert d[eu]|souffr\\p{L}+ d[eu]|souffre d'un|a souffert d'un) (?:une? )?(?:cancer|burn-?out|dépression|handicap|maladie)`,
  `${PERSON} (?:a été|était|est|part|revient|rentre) (?:en|de|d'un) (?:congé (?:de )?(?:maternité|paternité|parental)|arrêt maladie|burn-?out|dépression)`,
  `${PERSON} (?:est|a|bénéficie de) (?:une |la )?rqth`,
  // Decision, overall score, ranking
  "(?:je|nous|on) (?:le |la |l'|vous )?(?:recommand|déconseill)\\p{L}+", "recommandée? pour (?:le|ce) poste", "recommandation d'embauche",
  `${PERSON} (?:est )?à (?:recruter|embaucher|retenir|écarter|rejeter|privilégier)`, "candidature à (?:retenir|écarter|rejeter|privilégier)",
  `${PERSON} (?:ne )?(?:correspond|convient) (?:\\p{L}+ )?(?:au|à ce) (?:poste|profil)`,
  `${PERSON} (?:devrait|doit|pourrait|mérite d') ?être (?:retenue?|recrutée?|embauchée?|écartée?)`,
  "(?:bon|bonne|mauvaise?|excellente?|meilleure?) (?:candidate?|profil|candidature)", "(?:candidat|profil) idéal",
  "(?:score|note) (?:globale?|générale?|finale?)", "(?:score|note|évaluation|candidate?|profil) ?(?:: ?|de |est de )\\d+(?:[.,]\\d+)? ?(?:/|sur) ?(?:5|10|20|100)",
  // The candidate is free not to ask anything
  "(?:posé|pose|a|eu) aucune question(?! en suspens)", "pas (?:posé )?de questions?(?! en suspens)", "sans poser de questions?",
];

const forbidden = new RegExp(`(?<![\\p{L}\\p{N}])(?:${FORBIDDEN.join("|")})(?![\\p{L}\\p{N}])`, "iu");

const sentences = (text: string) => text.trim().split(/(?<=[.!?…])\s+(?=\p{Lu})/u).filter(Boolean);

/** The sentences that may be shown, or an empty string. */
export const allowedText = (text: string | null | undefined, most = Number.MAX_SAFE_INTEGER): string =>
  sentences((text ?? "").normalize("NFC"))
    .filter((sentence) => !forbidden.test(sentence.replace(/[’ʼ]/g, "'")))
    .slice(0, most)
    .join(" ");
