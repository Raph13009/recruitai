"use server";

import { refresh } from "next/cache";
import { text } from "@/app/actions/form-state";
import { requireRecruiter } from "@/lib/auth/dal";
import { getRecording } from "@/lib/db/replay";
import { purgeRecording } from "@/lib/recording/lifecycle";

/** Deletes one video. The transcript and the analysis stay. There is no undo. */
export async function removeRecording(formData: FormData): Promise<void> {
  const recruiter = await requireRecruiter();
  const recording = await getRecording(text(formData, "id"));
  if (recording?.agency_id === recruiter.agency.id) await purgeRecording(recording, "manual");
  refresh();
}
