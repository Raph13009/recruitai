"use client";

import { useActionState } from "react";
import { EMPTY_FORM } from "@/app/actions/form-state";
import { saveSalaryVisibility } from "@/app/actions/jobs";

/** The recruiter keeps the salary. Checking the box removes it from what the interviewer knows. */
export function SalaryVisibility({ jobId, hidden }: { jobId: string; hidden: boolean }) {
  const [state, action] = useActionState(saveSalaryVisibility, EMPTY_FORM);
  return (
    <form action={action} className="space-y-1">
      <input type="hidden" name="id" value={jobId} />
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          name="salary_hidden"
          defaultChecked={hidden}
          className="mt-0.5"
          onChange={(event) => event.currentTarget.form?.requestSubmit()}
        />
        <span>Cacher le salaire à l’intervieweur. Vous le voyez toujours, lui non.</span>
      </label>
      {state.error && <p className="text-sm text-destructive">{state.error}</p>}
    </form>
  );
}
