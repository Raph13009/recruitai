"use server";

import { refresh } from "next/cache";
import { requireRecruiter } from "@/lib/auth/dal";
import { getRecording } from "@/lib/db/replay";
import { purgeRecording } from "@/lib/recording/lifecycle";

/** Deletes the given videos. The transcript and the analysis stay. There is no undo. */
export async function removeRecording(formData: FormData): Promise<void> {
  const recruiter = await requireRecruiter();
  for (const id of formData.getAll("id")) {
    const recording = await getRecording(String(id));
    if (recording?.agency_id === recruiter.agency.id) await purgeRecording(recording, "manual");
  }
  refresh();
}
