// Data access for the candidates. Selects the same store as "@/lib/db".
import "server-only";
import { usingPostgres, usingSupabase } from "@/lib/db";
import { mockAts } from "@/lib/db/ats/mock";
import { supabaseAts } from "@/lib/db/ats/supabase";
import type { AtsStore } from "@/lib/db/ats/types";

/** False on the private PostgreSQL: the screens of the candidates do not exist there. */
export const candidatesAvailable = () => !usingPostgres();

const store = (): AtsStore => {
  if (!candidatesAvailable()) {
    throw new Error("Les candidats ne sont pas disponibles sur la base PostgreSQL privée : utilisez Supabase.");
  }
  return usingSupabase() ? supabaseAts : mockAts;
};

// async: an unsupported database rejects, like any other database error.
export const createCandidate: AtsStore["createCandidate"] = async (...a) => store().createCandidate(...a);
export const getCandidate: AtsStore["getCandidate"] = async (...a) => store().getCandidate(...a);
export const findCandidateByEmail: AtsStore["findCandidateByEmail"] = async (...a) => store().findCandidateByEmail(...a);
export const listCandidates: AtsStore["listCandidates"] = async (...a) => store().listCandidates(...a);
export const updateCandidate: AtsStore["updateCandidate"] = async (...a) => store().updateCandidate(...a);
export const deleteCandidate: AtsStore["deleteCandidate"] = async (...a) => store().deleteCandidate(...a);
export const fillCandidate: AtsStore["fillCandidate"] = async (...a) => store().fillCandidate(...a);
export const startErasing: AtsStore["startErasing"] = async (...a) => store().startErasing(...a);
export const listCandidatesToErase: AtsStore["listCandidatesToErase"] = async (...a) => store().listCandidatesToErase(...a);
export const addCv: AtsStore["addCv"] = async (...a) => store().addCv(...a);
export const deleteCv: AtsStore["deleteCv"] = async (...a) => store().deleteCv(...a);
export const listCvs: AtsStore["listCvs"] = async (...a) => store().listCvs(...a);
export const knownCvFiles: AtsStore["knownCvFiles"] = async (...a) => store().knownCvFiles(...a);
export const createApplication: AtsStore["createApplication"] = async (...a) => store().createApplication(...a);
export const getApplication: AtsStore["getApplication"] = async (...a) => store().getApplication(...a);
export const listApplications: AtsStore["listApplications"] = async (...a) => store().listApplications(...a);
export const updateApplication: AtsStore["updateApplication"] = async (...a) => store().updateApplication(...a);
export const listSessionsOfApplications: AtsStore["listSessionsOfApplications"] = async (...a) =>
  store().listSessionsOfApplications(...a);
export const listSessionsWithoutRecord: AtsStore["listSessionsWithoutRecord"] = async (...a) =>
  store().listSessionsWithoutRecord(...a);
export const listOldSessionsWithoutRecord: AtsStore["listOldSessionsWithoutRecord"] = async (...a) =>
  store().listOldSessionsWithoutRecord(...a);
export const updateLink: AtsStore["updateLink"] = async (...a) => store().updateLink(...a);
export const linkSession: AtsStore["linkSession"] = async (...a) => store().linkSession(...a);
