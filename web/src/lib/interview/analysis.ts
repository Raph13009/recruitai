export interface AnalysisEvidence {
  turn_id: string;
  quote: string;
}

export interface KeyPointResult {
  label: string;
  status: "covered" | "not_covered";
  statement: string | null;
  evidence: AnalysisEvidence[];
}

export interface CheckItem {
  kind: "unanswered" | "contradiction";
  statement: string;
  evidence: AnalysisEvidence[];
}

/** Evidence found in one transcript. It never carries a score, a ranking or a recommendation. */
export interface InterviewAnalysis {
  version: 1;
  generated_at: string;
  /** True when at least one candidate turn has no exact start time. */
  approximate_times: boolean;
  summary: string[];
  key_points: KeyPointResult[];
  to_check: CheckItem[];
}
