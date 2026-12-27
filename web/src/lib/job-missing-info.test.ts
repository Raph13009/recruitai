import { describe, expect, it } from "vitest";
import { candidatePayloadOf, dashboardOf, defaultInterviewer, readJob, type SessionContext } from "@/lib/db/helpers";
import type { InterviewSession, Job, Report } from "@/lib/db/types";
import { formatJobSalary } from "@/lib/format";
import { demoTurn, extractSalary, extractShift } from "@/lib/interview/demo-engine";
import { buildInterviewCsv, buildInterviewExport, buildInterviewPdf } from "@/lib/interview/export";
import { applyFact, emptyMemory } from "@/lib/interview/memory";
import { buildSystemInstruction } from "@/lib/interview/prompt";
import { buildReport, readReport, type InterviewReport } from "@/lib/interview/report";
import { answerJobQuestion, JOB_TOPICS, modelJobAnswer, UNKNOWN_JOB_INFO } from "@/lib/interview/tools";
import { GENERATED_PACK_ID, getDemoJobFacts, jobFactsSchema, readJobFacts, toJobBrief, type JobFacts } from "@/lib/job";
import { missingInfoNote } from "@/lib/job-sheet";
import { TEST_LOGISTICS_FACTS } from "@/lib/job.test-fixture";

const TODAY = "2026-11-17";
const NOTHING = /null|undefined|\bNaN\b|\b1,00|non renseigné|selon organisation/i;

/** Only a title. */
const bare = jobFactsSchema.parse({ agency: "Lyon Intérim", job_title: "Cariste" });
const job = toJobBrief(bare, TODAY);

/** What the first import stored when the brief said nothing. */
const oldImport = {
  ...TEST_LOGISTICS_FACTS,
  contract: "Non renseigné", salary_gross_hourly_eur: 1, salary_note: "Non renseigné dans le brief — ne pas inventer.",
  working_hours: ["selon organisation du site"], experience: "Inconnu",
  disclaimer: "Poste généré depuis un brief client. Ne pas inventer ce qui est marqué inconnu.",
  prompt_pack_id: "fideliance_collaborateur_comptable", scenario_id: "brief_123", job_origin: "brief_import",
} satisfies JobFacts;

describe("job facts", () => {
  it("needs only a title", () => {
    expect(bare).toMatchObject({
      location: null, contract: null, salary_gross_hourly_eur: null, salary_note: null, working_hours: [], tasks: null,
      experience: null, start_date_rule: null, disclaimer: "",
    });
    expect(job).toMatchObject({ start_date: null, start_date_fr: null });
  });

  it("reads the stand-ins of old rows as unknown, once and for all", () => {
    const read = readJobFacts(oldImport);
    expect(read).toMatchObject({
      contract: null, salary_gross_hourly_eur: null, salary_note: null, working_hours: [], experience: null,
      start_date_rule: null, disclaimer: "", prompt_pack_id: GENERATED_PACK_ID, tasks: oldImport.tasks, location: "Lyon",
    });
    expect(readJobFacts(jobFactsSchema.parse(read))).toEqual(jobFactsSchema.parse(read));
  });

  it("keeps complete old rows as they are", () => {
    expect(readJobFacts(TEST_LOGISTICS_FACTS)).toEqual(TEST_LOGISTICS_FACTS);
    expect(toJobBrief(TEST_LOGISTICS_FACTS, TODAY).start_date).toBe("2026-11-23");
  });

  it("drops the invented start date of an old import, and keeps the one chosen since", () => {
    expect(readJobFacts({ ...oldImport, salary_gross_hourly_eur: 14 }).start_date_rule).toBeNull();
    const chosen = { ...readJobFacts(oldImport), start_date_rule: "next_monday" };
    expect(readJobFacts(chosen).start_date_rule).toBe("next_monday");
  });

  it("does not take a catalog row that nobody completed for a complete one", () => {
    const row = { ...getDemoJobFacts(), salary_gross_hourly_eur: 1, start_date_rule: "next_monday" };
    expect(readJobFacts(row)).toMatchObject({ salary_gross_hourly_eur: null, start_date_rule: null });
  });
});

describe("what is displayed", () => {
  it("shows a salary only when there is one", () => {
    expect(formatJobSalary(job)).toBe("—");
    expect(formatJobSalary(toJobBrief(oldImport))).toBe("—");
    expect(formatJobSalary({ salary_gross_hourly_eur: 12.5 })).toBe("12,50 € /h");
    expect(formatJobSalary({ salary_gross_hourly_eur: null, salary_note: "38 000 € brut par an" })).toBe("38 000 € brut par an");
  });

  it("gives the lobby and the dashboard honest values", () => {
    const row: Job = {
      id: "j", agency_id: "a", title: "Cariste", location: "Non précisé", status: "open",
      facts: { ...oldImport, location: "Non précisé" }, created_at: "", updated_at: "",
    };
    expect(readJob(row).location).toBe("");
    const [listed] = dashboardOf([row], []).jobs;
    expect(listed.brief).toMatchObject({ salary_gross_hourly_eur: null, start_date_fr: null });
    const payload = candidatePayloadOf(
      {
        session: { token: "t", status: "created" } as InterviewSession, job: row, brief: listed.brief,
        agency: { interviewer: defaultInterviewer(), branding: {} }, config: { ai_disclosure: "" },
      } as SessionContext,
      { engine: "demo", video: false, sandbox: false },
    );
    expect(payload.job).toMatchObject({ salary_gross_hourly_eur: null, location: null, start_date_fr: null, working_hours: [] });
  });
});

describe("what is spoken", () => {
  it("never puts a missing value in the built-in prompt", () => {
    for (const mode of ["interim", "short_leadership"] as const) {
      const prompt = buildSystemInstruction({ ...job, interview_mode: mode }, "Camille");
      expect(prompt).not.toMatch(NOTHING);
      expect(prompt).not.toMatch(/^(Salaire|Contrat|Lieu|Début|Tâches|Horaires possibles|Expérience) :/m);
      expect(prompt).toContain("Poste : Cariste");
    }
  });

  it("tells the interviewer to stay silent about it, and what to answer", () => {
    const note = missingInfoNote(job);
    expect(note).toContain("le salaire");
    expect(note).toContain("les horaires");
    expect(note).toContain("N'en parle jamais de toi-même");
    expect(note).toContain("le recruteur pourra lui répondre");
    expect(missingInfoNote(toJobBrief(TEST_LOGISTICS_FACTS))).toBe("");
    expect(missingInfoNote({ ...job, salary_note: "38 000 € brut par an" })).not.toContain("le salaire");
    expect(missingInfoNote({ ...job, salary_note: "38 000 € brut par an", salary_hidden: true })).toContain("le salaire");
  });

  it("does not forbid the questions about the candidate's own wishes", () => {
    expect(missingInfoNote(job)).toMatch(/n'empêche pas[^.]*attentes[^.]*disponibilité/);
  });

  it("gives the model the context of the job for what the sheet does not say", () => {
    const context = "Télétravail deux jours par semaine. Tickets restaurant.";
    const withContext = toJobBrief({
      ...bare, location: "Lyon", job_origin: "brief_import", prompt_pack_id: GENERATED_PACK_ID,
      prompt_overrides: { v: 1, sections: { job_context: context } },
    }, TODAY);
    for (const topic of ["other", "salary", "hours"] as const) expect(modelJobAnswer(topic, withContext)).toContain(context);
    expect(modelJobAnswer("other", withContext)).toContain("le recruteur pourra lui répondre");
    expect(modelJobAnswer("location", withContext)).toBe("Le poste est à Lyon.");
    // The context of a catalog job is in its pack.
    expect(modelJobAnswer("other", toJobBrief(getDemoJobFacts()))).toContain("job_context");
    expect(modelJobAnswer("other", job)).toBe(UNKNOWN_JOB_INFO);
    // The scripted interviewer reads its answers aloud: it only gets the sheet.
    expect(answerJobQuestion("other", withContext)).toBe(UNKNOWN_JOB_INFO);
  });

  it("answers that the recruiter will know", () => {
    for (const topic of JOB_TOPICS.filter((t) => t !== "agency")) {
      expect(answerJobQuestion(topic, job)).toBe(UNKNOWN_JOB_INFO);
      expect(answerJobQuestion(topic, toJobBrief(oldImport))).not.toMatch(NOTHING);
    }
    expect(answerJobQuestion("salary", { ...job, salary_note: "38 000 € brut par an" })).toBe("38 000 € brut par an.");
    expect(answerJobQuestion("salary", { ...job, salary_note: "38 000 € brut par an", salary_hidden: true })).toBe(UNKNOWN_JOB_INFO);
    expect(modelJobAnswer("salary", {
      ...job, salary_note: "38 000 € brut par an", salary_hidden: true, job_origin: "brief_import",
      prompt_overrides: { v: 1, sections: { job_context: "Salaire 38 000 € brut par an. Télétravail deux jours." } },
    })).toBe(UNKNOWN_JOB_INFO);
  });

  it("keeps the scripted interviewer from naming it", () => {
    const memory = emptyMemory();
    const say = (step: Parameters<typeof demoTurn>[0]["step"], text: string) => demoTurn({ step, text, job, memory, persona: "Camille", today: TODAY });
    const available = say("availability", "À partir du 5 janvier");
    expect(available.next).toBe("salary"); // no slot to choose from
    expect(available.say).toBe("C'est noté. Quelles sont vos attentes salariales ?");
    expect(say("questions", "Quel est le salaire ?").say).toContain("Le recruteur pourra vous répondre");
    expect(say("shift", "le matin").say).not.toMatch(NOTHING);
    expect(extractShift("le matin", [])).toBeNull();
    expect(extractSalary("ca me va", null)).toBeNull();
  });
});

describe("reports and exports", () => {
  const session = {
    id: "s", token: "t", candidate_label: "C-1", status: "completed", created_at: "2026-11-17T09:00:00.000Z",
    started_at: null, completed_at: null, memory: emptyMemory(),
  } as InterviewSession;
  const asReport = (content: InterviewReport) => ({ id: "r", content, analysis: null }) as Report;
  let memory = applyFact(emptyMemory(), { field: "salary_expectation", raw: "14 euros", normalized: "14" }, []);
  memory = applyFact(memory, { field: "availability", raw: "en janvier", normalized: "2027-01-04" }, []);
  const build = (brief: typeof job) =>
    buildReport({ sessionId: "s", candidateLabel: "C-1", isSynthetic: false, mode: "audio", job: brief, memory, transcriptTurns: 1 });

  it("compares the candidate with nothing that the sheet does not say", () => {
    const report = build(job);
    expect(report.points_to_review).toEqual([]);
    expect(report.not_collected).toEqual(["experience_sector"]);
    expect(report.job).toMatchObject({ salary_gross_hourly_eur: null, start_date: null, location: null });
  });

  it("cleans the reports written with 1 €/h", () => {
    const old: InterviewReport = {
      ...build(job),
      job: { agency: "A", title: "T", location: "Lyon", start_date: "2026-11-23", working_hours: ["selon organisation du site"], salary_gross_hourly_eur: 1 },
      points_to_review: ["Attente salariale déclarée : 14,00 € brut/h. Salaire de la fiche : 1,00 € brut/h.", "Le candidat a posé des questions : à relire."],
    };
    const read = readReport(old);
    expect(read.points_to_review).toEqual(["Le candidat a posé des questions : à relire."]);
    expect(read.job).toMatchObject({ salary_gross_hourly_eur: null, working_hours: [], location: "Lyon" });
    expect(readReport(build(toJobBrief(TEST_LOGISTICS_FACTS, TODAY))).points_to_review).toHaveLength(2);
  });

  it("exports a salary that is not hourly", () => {
    const content = build({ ...job, salary_note: "2 100 € brut par mois" });
    expect(content.job.salary_note).toBe("2 100 € brut par mois");
    const pdf = Buffer.from(buildInterviewPdf({ session, reports: [asReport(content)], transcript: [] })).toString("latin1");
    expect(pdf).toContain("2 100 ");
    expect(pdf).toContain("brut par mois");
    expect(readReport({ ...content, job: { ...content.job, salary_note: "Non renseigné" } }).job.salary_note).toBeNull();
  });

  it("prints a dash in the exports", () => {
    const report = asReport(build(job));
    const pdf = Buffer.from(buildInterviewPdf({ session, reports: [report], transcript: [] })).toString("latin1");
    const csv = buildInterviewCsv({ session, reports: [report], transcript: [] });
    const json = JSON.stringify(buildInterviewExport({ session, reports: [report], transcript: [], audience: "recruiter" }).attempts);
    expect(pdf).toContain("Salaire fiche");
    expect(pdf).not.toMatch(NOTHING);
    expect(csv).not.toMatch(NOTHING);
    expect(json).toContain('"salary_gross_hourly_eur":null');
  });
});
