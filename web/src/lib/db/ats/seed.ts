// Fictional candidates of the demo agency, so that the board has something to show.
import { randomUUID } from "node:crypto";
import type { Application, Candidate, CandidateCv, CvMatch, CvProfile } from "@/lib/db/ats/types";
import type { InterviewSession, Job } from "@/lib/db/types";

interface Person {
  first_name: string;
  last_name: string;
  civility: Candidate["civility"];
  email: string | null;
  phone: string | null;
  daysAgo: number;
  stage: Application["stage"];
  cv?: CvProfile;
  match?: Pick<CvMatch, "level" | "matches" | "to_check">;
  /** Token of an interview of the seed. */
  interview?: string;
  /** The link was never used, and has expired. */
  expiredLink?: boolean;
}

const PEOPLE: Person[] = [
  {
    first_name: "Léa", last_name: "Martin", civility: "madame", email: "lea.martin@example.test", phone: "06 00 00 00 01",
    daysAgo: 6, stage: "interview_done", interview: "demo-lea-martin",
    cv: {
      experiences: [
        {
          title: "Collaboratrice comptable", company: "Cabinet Exemple", period: "2024 – 2026",
          description: "Révision des comptes, déclarations fiscales et sociales, relation avec les clients TPE.",
        },
        { title: "Assistante comptable", company: "Atelier Fictif", period: "2022 – 2024", description: "Saisie et lettrage." },
      ],
      education: [{ title: "DCG", school: "Lycée Exemple", year: "2022" }],
      skills: ["CEGID", "Excel", "Pack Office"],
      languages: ["Français", "Anglais (B2)"],
    },
    match: {
      level: "strong",
      matches: [
        { criterion: "Révision et déclarations fiscales et sociales", evidence: "Révision des comptes, déclarations fiscales et sociales" },
        { criterion: "Relation client", evidence: "relation avec les clients TPE" },
        { criterion: "Logiciel CEGID", evidence: "CEGID" },
      ],
      to_check: ["La préparation des comptes annuels n’apparaît pas dans le CV."],
    },
  },
  {
    first_name: "Karim", last_name: "Benali", civility: "monsieur", email: "karim.benali@example.test", phone: null,
    daysAgo: 4, stage: "interview_done", interview: "demo-karim-benali",
    cv: {
      experiences: [
        {
          title: "Comptable en alternance", company: "Finances Exemple", period: "2024 – 2026",
          description: "Saisie, lettrage et préparation de bilans avec un collaborateur senior.",
        },
      ],
      education: [{ title: "BTS Comptabilité et gestion", school: "Lycée Exemple", year: "2025" }],
      skills: ["Sage", "Excel"],
      languages: ["Français", "Arabe"],
    },
    match: {
      level: "medium",
      matches: [
        { criterion: "Production comptable", evidence: "Saisie, lettrage et préparation de bilans" },
        { criterion: "Pack Office", evidence: "Excel" },
      ],
      to_check: ["Le CV ne mentionne pas de déclarations fiscales.", "Le niveau de diplôme demandé est à vérifier."],
    },
  },
  {
    first_name: "Nadia", last_name: "Rossi", civility: "madame", email: "nadia.rossi@example.test", phone: "06 00 00 00 03",
    daysAgo: 12, stage: "interview_sent", expiredLink: true,
    cv: {
      experiences: [
        { title: "Conseillère de vente", company: "Boutique Exemple", period: "2021 – 2026", description: "Accueil, encaissement et gestion des stocks." },
      ],
      education: [{ title: "Bac professionnel Commerce", school: null, year: "2020" }],
      skills: ["Encaissement", "Excel"],
      languages: ["Français", "Italien"],
    },
    match: {
      level: "weak",
      matches: [{ criterion: "Pack Office", evidence: "Excel" }],
      to_check: ["Le CV ne montre pas d’expérience en comptabilité."],
    },
  },
  {
    first_name: "Thomas", last_name: "Petit", civility: "monsieur", email: "thomas.petit@example.test", phone: null,
    daysAgo: 1, stage: "to_qualify",
  },
  {
    first_name: "Inès", last_name: "Moreau", civility: null, email: null, phone: "06 00 00 00 05",
    daysAgo: 2, stage: "to_qualify",
    cv: {
      experiences: [
        { title: "Gestionnaire de paie", company: "Groupe Fictif", period: "2023 – 2026", description: "Paie de 80 salariés et déclarations sociales." },
      ],
      education: [{ title: "Licence Comptabilité", school: "Université Exemple", year: "2023" }],
      skills: ["Silae", "Excel"],
      languages: ["Français"],
    },
    match: {
      level: "medium",
      matches: [
        { criterion: "Déclarations sociales", evidence: "déclarations sociales" },
        { criterion: "Bac+3 en comptabilité", evidence: "Licence Comptabilité" },
      ],
      to_check: ["L’expérience de la révision des comptes est à vérifier."],
    },
  },
];

const DAY_MS = 86_400_000;

export function seedAts(
  store: {
    candidates: Candidate[]; candidate_cvs: CandidateCv[]; applications: Application[]; sessions: InterviewSession[];
  },
  job: Job,
  now = Date.now(),
): void {
  for (const person of PEOPLE) {
    const created_at = new Date(now - person.daysAgo * DAY_MS).toISOString();
    const { civility, first_name, last_name, email, phone } = person;
    const candidate: Candidate = {
      id: randomUUID(), agency_id: job.agency_id, email, civility, first_name, last_name, phone,
      created_at, last_contact_at: created_at, archived_at: null, erasing_at: null,
    };
    store.candidates.push(candidate);
    const cv: CandidateCv | undefined = person.cv && {
      id: randomUUID(), agency_id: job.agency_id, candidate_id: candidate.id, size_bytes: 48_000, file_key: null, first_name, last_name,
      filename: `CV ${first_name} ${last_name}.pdf`, profile: person.cv, created_at,
    };
    if (cv) store.candidate_cvs.push(cv);
    const application: Application = {
      id: randomUUID(), agency_id: job.agency_id, candidate_id: candidate.id, job_id: job.id, job_title: job.title,
      stage: person.stage, match_started_at: null, created_at, stage_changed_at: created_at,
      match: person.match && cv
        ? { version: 1, ...person.match, cv_id: cv.id, job_updated_at: job.updated_at, generated_at: created_at }
        : null,
    };
    store.applications.push(application);

    const identity = {
      application_id: application.id, candidate_email: email,
      candidate_civility: civility, candidate_first_name: first_name, candidate_last_name: last_name,
    };
    const interview = store.sessions.find((s) => s.token === person.interview);
    if (interview) Object.assign(interview, identity);
    const unused = store.sessions.find((s) => s.status === "created");
    if (person.expiredLink && unused) {
      store.sessions.push({
        ...structuredClone(unused), ...identity, id: randomUUID(), token: `demo-expire-${randomUUID()}`,
        candidate_label: `${first_name} ${last_name} (synthétique)`,
        created_at, invited_at: created_at, expires_at: new Date(Date.parse(created_at) + 7 * DAY_MS).toISOString(),
      });
    }
  }
}
