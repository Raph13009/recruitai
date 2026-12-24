import { startTransition, type FormEvent } from "react";

/**
 * React empties a form after its action. Used as `onSubmit`, this sends the form and leaves what was typed,
 * the chosen file and the menus as they are.
 */
export const keepForm = (action: (data: FormData) => void) => (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();
  const { submitter } = event.nativeEvent as SubmitEvent;
  const data = new FormData(event.currentTarget, submitter);
  startTransition(() => action(data));
};
