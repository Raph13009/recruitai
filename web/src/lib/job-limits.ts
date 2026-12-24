// Shared by the forms and the server.

/** Vercel refuses a request above 4.5 MB, and `serverActions.bodySizeLimit` one above 4 MB. */
export const MAX_PDF_BYTES = 4_000_000;
export const MIN_BRIEF_TEXT = 20;
export const MAX_BRIEF_TEXT = 40_000;

export const MAX_KEY_POINTS = 12;
export const MAX_KEY_POINT_LENGTH = 80;
export const MAX_SALARY_NOTE = 400;
