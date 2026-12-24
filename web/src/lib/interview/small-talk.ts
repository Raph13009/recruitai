// Replies that carry no answer. Used to count the answers and to know who ended the call.

/** Greetings, thanks and "oui" alone. */
const COURTESY = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${[
    "bonjour", "bonsoir", "all[ôo]", "oui", "ouais", "non", "ok", "okay", "d'accord", "merci(?: beaucoup| bien)?", "voilà",
    "parfait", "très bien", "bien sûr", "enchantée?", "s'il vous plaît", "et vous", "je vous en prie", "je vous remercie",
    "je vous (?:entends?|écoute|reçois)(?: très| parfaitement)?(?: bien)?", "ça marche", "c'est (?:bon|parfait|noté)",
    "on peut (?:y aller|commencer)", "allons-y", "je suis prête?", "au revoir", "à (?:bientôt|vous aussi)", "vous aussi", "bye", "de même",
    "bonne (?:journée|soirée|continuation|fin de journée)", "(?:monsieur|madame)",
  ].join("|")})(?![\\p{L}\\p{N}])`,
  "giu",
);

/** "Je dois y aller", but not "je dois partir à 17 h" or "je vais partir de mon cabinet". */
const LEAVING = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${[
    "(?:je (?:dois|vais(?: devoir)?)|il (?:faut|va falloir) que) (?:j'y aille|y aller|partir(?= ?(?:[.,!]|$|maintenant|tout de suite))|raccrocher|(?:je )?vous laisser?)",
    "(?:arrêter|stopper|terminer|interrompre|mettre (?:fin|un terme) à) (?:là|ici|l'appel|l'entretien|cet (?:appel|entretien)|la conversation)",
    "on (?:s'arrête|arrête) (?:là|ici)", "au revoir", "bye",
  ].join("|")})(?![\\p{L}\\p{N}])`,
  "iu",
);

const plain = (text: string) => text.normalize("NFC").replace(/[’ʼ]/g, "'");

export const asksToLeave = (text: string) => LEAVING.test(plain(text));

/** True when no sentence says anything about the candidate. */
export const isSmallTalk = (text: string) =>
  plain(text)
    .split(/(?<=[.!?…])\s+/)
    .every((sentence) => LEAVING.test(sentence) || !/[\p{L}\p{N}]/u.test(sentence.replace(COURTESY, " ")));
