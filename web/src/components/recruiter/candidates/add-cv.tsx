"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2Icon, UploadIcon } from "lucide-react";
import { toast } from "sonner";
import { STAYS } from "@/components/recruiter/candidates/use-action";
import { Button } from "@/components/ui/button";
import { refusalOf, sendCv } from "@/lib/client/import-queue";

const askBeforeLeaving = (event: BeforeUnloadEvent) => event.preventDefault();

/** « Ajouter un CV »: one PDF for this candidate, whatever the e-mail written in it. */
export function AddCv({ candidateId }: { candidateId: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [sending, setSending] = useState(false);

  async function send(file: File) {
    const refusal = await refusalOf(file);
    if (refusal) return void toast.error(refusal);
    setSending(true);
    window.addEventListener("beforeunload", askBeforeLeaving);
    const result = await sendCv(file, { candidateId });
    window.removeEventListener("beforeunload", askBeforeLeaving);
    setSending(false);
    // The answer can ask for something, and the recruiter may be on another page: it waits to be closed.
    if (result.status === "failed") return void toast.error(`${file.name} : ${result.message}`, STAYS);
    toast.success(result.message, STAYS);
    router.refresh();
  }

  return (
    <>
      <Button type="button" variant="outline" size="sm" disabled={sending} onClick={() => input.current?.click()}>
        {sending ? <Loader2Icon className="animate-spin" /> : <UploadIcon />}
        <span aria-live="polite">{sending ? "Lecture du CV…" : "Ajouter un CV"}</span>
      </Button>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        aria-label="CV du candidat, en PDF"
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void send(file);
        }}
      />
    </>
  );
}
