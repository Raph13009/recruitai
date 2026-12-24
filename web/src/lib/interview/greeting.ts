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

export function formalGreeting(candidate?: CandidateIdentity | null): string {
  const name = formalName(candidate);
  return name ? `Bonjour ${name}` : "Bonjour";
}

const GENERIC_HELLO = /^bonjour(\s+(à (vous|tous)|madame|monsieur)(\s*(,|ou|et)?\s*(madame|monsieur))?)?(?![\p{L}])/iu;
const ASKS_NAME = /vous appel(er|ez)|m['’]adresse[r]? à vous|votre (nom|prénom)/i;

/**
 * Starts the opening with « Bonjour Monsieur Dupont », whatever greeting the agency saved.
 * The question about the name is dropped, since we know it.
 */
export function personalizeOpening(opening: string, candidate?: CandidateIdentity | null): string {
  if (!formalName(candidate)) return opening;
  const hello = formalGreeting(candidate);
  const greeted = GENERIC_HELLO.test(opening.trim())
    ? opening.trim().replace(GENERIC_HELLO, hello)
    : `${hello}. ${opening.trim()}`;
  const kept = greeted.replace(/[^.!?]*\?/g, (question) => (ASKS_NAME.test(question) ? "" : question)).trim();
  if (kept === greeted || kept.endsWith("?")) return kept;
  return `${kept} Pouvons-nous commencer ?`;
}

/** Spoken instead of the opening when the call restarts after a cut. */
export function resumeGreeting(candidate?: CandidateIdentity | null): string {
  const name = formalName(candidate);
  return `${name ? `${name}, je` : "Je"} vous prie de nous excuser pour cette interruption. Pouvons-nous reprendre notre entretien ?`;
}

/** What the interviewer must know about the person it speaks to. It goes after the pack, whose text an agency can change. */
export function addressNote(candidate?: CandidateIdentity | null): string {
  const name = formalName(candidate);
  if (!name) return "";
  return `

## Comment t'adresser au candidat
Cette section a priorité sur toute autre indication au sujet du nom.
Tu parles à ${name}. Vouvoie toujours, avec une politesse formelle.
Dis « ${name} » à l'ouverture et à l'au revoir, et très rarement entre les deux. N'utilise jamais le prénom seul.
Ne demande pas son nom : tu le connais. Si la personne te corrige, excuse-toi brièvement et suis sa correction.${
    candidate?.civility ? "" : "\nNe dis ni « Madame » ni « Monsieur » : sa civilité n'est pas connue, et tu ne la devines pas."
  }`;
}
