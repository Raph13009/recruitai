"use server";

import { refresh } from "next/cache";
import { text } from "@/app/actions/form-state";
import { requireRecruiter } from "@/lib/auth/dal";
import { getSession } from "@/lib/db";
import { purgeSessionRecordings } from "@/lib/recording/lifecycle";

/** Deletes every video of one attempt. The transcript and the analysis stay. There is no undo. */
export async function removeAttemptVideos(formData: FormData): Promise<void> {
  const recruiter = await requireRecruiter();
  const session = await getSession(recruiter.agency.id, text(formData, "session"));
  if (session) await purgeSessionRecordings(session.id, "manual", Number(text(formData, "attempt")));
  refresh();
}
