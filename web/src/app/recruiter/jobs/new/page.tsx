import { redirect } from "next/navigation";

export const metadata = { title: "Postes" };

/** Job creation UI is disabled for now (bêta) — posts come from prompt packs. */
export default function NewJobPage() {
  redirect("/recruiter/jobs");
}
