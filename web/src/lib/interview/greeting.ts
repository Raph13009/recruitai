import { z } from "zod";

/** How the interviewer addresses the candidate. Typed by the recruiter, never guessed from a first name. */
export const CIVILITIES = ["madame", "monsieur"] as const;
export type Civility = (typeof CIVILITIES)[number];

export interface CandidateIdentity {
  civility: Civility | null;
  first_name: string | null;
  last_name: string | null;
}

// The name goes in the interviewer's instructions: letters only, so that it cannot carry any.
const nameSchema = z
  .string()
  .trim()
  .max(60, "Un nom ne peut pas dépasser 60 caractères.")
  .regex(/^\p{L}[\p{L}\p{M} '’.-]*$/u, "Utilisez uniquement des lettres pour le nom et le prénom.");
export const optionalName = z.literal("").transform(() => null).or(nameSchema);

export const candidateIdentitySchema = z
  .object({
    civility: z.enum([...CIVILITIES, "unspecified"], "Choisissez la civilité."),
    first_name: optionalName,
    last_name: z.string().trim().min(1, "Indiquez le nom du candidat.").pipe(nameSchema),
  })
  .refine((c) => c.civility !== "unspecified" || c.first_name, {
    message: "Sans civilité, indiquez aussi le prénom.",
    path: ["first_name"],
  })
  .transform((c): CandidateIdentity => ({ ...c, civility: c.civility === "unspecified" ? null : c.civility }));

/** « DUPONT » would be spelled out by a synthetic voice. Mixed case is kept: « McCarthy », « de Vigny ». */
function spoken(name: string): string {
  if (name !== name.toUpperCase() && name !== name.toLowerCase()) return name;
  return name.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_, before, letter) => before + letter.toUpperCase());
}

/** « Monsieur Dupont », « Camille Dupont » without a civility, or null when we cannot address them properly. */
export function formalName(candidate?: CandidateIdentity | null): string | null {
  if (!candidate?.last_name) return null;
  const last = spoken(candidate.last_name);
  if (candidate.civility) return `${candidate.civility === "madame" ? "Madame" : "Monsieur"} ${last}`;
  return candidate.first_name ? `${spoken(candidate.first_name)} ${last}` : null;
}

/** Name shown to the recruiter in lists. */
export function candidateDisplayName(candidate: CandidateIdentity): string {
  return [candidate.first_name, candidate.last_name].filter(Boolean).join(" ");
}

/** First name when we have it, otherwise the formal name. Never a bare last name. */
export function spokenAddress(candidate?: CandidateIdentity | null): string | null {
  if (candidate?.first_name) return spoken(candidate.first_name);
  return formalName(candidate);
}

export function formalGreeting(candidate?: CandidateIdentity | null): string {
  const name = spokenAddress(candidate);
  return name ? `Bonjour ${name}` : "Bonjour";
}

const GENERIC_HELLO = /^bonjour(\s+(à (vous|tous)|madame|monsieur)(\s*(,|ou|et)?\s*(madame|monsieur))?)?(?![\p{L}])/iu;
const ASKS_NAME = /vous appel(er|ez)|m['’]adresse[r]? à vous|votre (nom|prénom)|comment souhaitez-vous/i;

/**
 * Starts the opening with the candidate’s first name, whatever greeting was saved.
 * Any question about the name is dropped: the interviewer already knows it.
 */
export function personalizeOpening(opening: string, candidate?: CandidateIdentity | null): string {
  const hello = formalGreeting(candidate);
  const known = Boolean(spokenAddress(candidate));
  const base = opening.trim();
  const greeted = !known
    ? base.replace(/[^.!?]*\?/g, (question) => (ASKS_NAME.test(question) ? "" : question)).trim() || base
    : GENERIC_HELLO.test(base)
      ? base.replace(GENERIC_HELLO, hello)
      : `${hello}. ${base}`;
  const kept = known
    ? greeted.replace(/[^.!?]*\?/g, (question) => (ASKS_NAME.test(question) ? "" : question)).trim()
    : greeted;
  return kept.replace(/\s{2,}/g, " ").replace(/\s+\./g, ".");
}

/** Spoken instead of the opening when the call restarts after a cut. */
export function resumeGreeting(candidate?: CandidateIdentity | null): string {
  const name = spokenAddress(candidate);
  return `${name ? `${name}, je` : "Je"} vous prie de nous excuser pour cette interruption. Pouvons-nous reprendre notre entretien ?`;
}

/** What the interviewer must know about the person it speaks to. It goes after the pack, whose text an agency can change. */
export function addressNote(candidate?: CandidateIdentity | null): string {
  const address = spokenAddress(candidate);
  if (!address) return "";
  const full = candidateDisplayName(candidate!) || address;
  const first = candidate?.first_name ? spoken(candidate.first_name) : null;
  return `

## Comment t'adresser au candidat
Cette section a priorité sur toute autre indication au sujet du nom.
Tu parles à ${full}. Vouvoie toujours.
${first ? `À l'ouverture et à l'au revoir, appelle la personne par son prénom : « ${first} ».` : `À l'ouverture et à l'au revoir, dis « ${address} ».`}
N'utilise le nom que très rarement entre les deux.
Ne demande jamais son nom, ni comment t'adresser à elle : tu le connais déjà. Si la personne te corrige, excuse-toi brièvement et suis sa correction.${
    candidate?.civility ? "" : "\nNe dis ni « Madame » ni « Monsieur » : sa civilité n'est pas connue, et tu ne la devines pas."
  }`;
}
