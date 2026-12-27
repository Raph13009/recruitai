import { redirect } from "next/navigation";

/** The old correction step. The job page is now the only place to review a new job. */
export default async function ReviewJobPage({ params }: PageProps<"/recruiter/jobs/[id]/review">) {
  const { id } = await params;
  redirect(`/recruiter/jobs/${id}`);
}
