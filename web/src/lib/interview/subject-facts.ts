import type { InterviewReport, ReportFact } from "@/lib/interview/report";

export type SubjectFactKind = "experience" | "tasks" | "availability" | "shift" | "salary";

export type SubjectFacts = {
  kind: SubjectFactKind;
  label: string;
  items: ReportFact[];
};

const one = (fact: ReportFact | null) => (fact ? [fact] : []);

function fold(label: string): string {
  return label.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function kindOf(label: string): SubjectFactKind | null {
  const text = fold(label);
  if (/disponib/.test(text)) return "availability";
  if (/salaire|pretention|remuneration/.test(text)) return "salary";
  if (/creneau|horaire|shift/.test(text)) return "shift";
  if (/tache/.test(text)) return "tasks";
  if (/experience/.test(text)) return "experience";
  return null;
}

function factsOf(kind: SubjectFactKind, report: InterviewReport): ReportFact[] {
  const declared = report.declared;
  if (kind === "experience") return declared.experience_sector;
  if (kind === "tasks") return declared.experience_tasks;
  if (kind === "availability") return one(declared.availability);
  if (kind === "shift") return one(declared.shift_preference);
  return one(declared.salary_expectation);
}

const KIND_LABEL: Record<SubjectFactKind, string> = {
  experience: "Expérience",
  tasks: "Tâches déjà faites",
  availability: "Disponibilité",
  shift: "Créneau",
  salary: "Attente salariale",
};

/** Declarations that belong under one job subject. Each fact is used once, on the first matching subject. */
export function factsBySubject(labels: string[], report: InterviewReport): Map<string, SubjectFacts[]> {
  const used = new Set<SubjectFactKind>();
  const hasTasksSubject = labels.some((label) => kindOf(label) === "tasks");
  const byLabel = new Map<string, SubjectFacts[]>();

  for (const label of labels) {
    const kind = kindOf(label);
    if (!kind || used.has(kind)) continue;
    const groups: SubjectFacts[] = [];
    const items = factsOf(kind, report);
    if (items.length) groups.push({ kind, label: KIND_LABEL[kind], items });
    used.add(kind);
    if (kind === "experience" && !hasTasksSubject && !used.has("tasks")) {
      const tasks = factsOf("tasks", report);
      if (tasks.length) groups.push({ kind: "tasks", label: KIND_LABEL.tasks, items: tasks });
      used.add("tasks");
    }
    if (groups.length) byLabel.set(label, groups);
  }
  return byLabel;
}

/** Declarations that no job subject covers: the name given, and the candidate's own questions. */
export function unmatchedFacts(report: InterviewReport): SubjectFacts[] {
  const groups: SubjectFacts[] = [];
  if (report.declared.name) groups.push({ kind: "experience", label: "Nom donné", items: [report.declared.name] });
  if (report.declared.candidate_questions.length) {
    groups.push({ kind: "experience", label: "Questions posées", items: report.declared.candidate_questions });
  }
  return groups;
}

const ALL_KINDS: SubjectFactKind[] = ["experience", "tasks", "availability", "shift", "salary"];

/** Name, questions, and any declaration that no job subject took. */
export function leftoverFacts(labels: string[], report: InterviewReport): SubjectFacts[] {
  const used = new Set([...factsBySubject(labels, report).values()].flat().map((group) => group.kind));
  const groups = unmatchedFacts(report);
  for (const kind of ALL_KINDS) {
    if (used.has(kind)) continue;
    const items = factsOf(kind, report);
    if (items.length) groups.push({ kind, label: KIND_LABEL[kind], items });
  }
  return groups;
}
