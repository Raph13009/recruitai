import { redirect } from "next/navigation";

export const metadata = { title: "Postes" };

/** Job creation is disabled — posts come from prompt packs only. */
export default function NewJobPage() {
  redirect("/recruiter/jobs");
}
