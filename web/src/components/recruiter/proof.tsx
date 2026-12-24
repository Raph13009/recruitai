import { PlayIcon } from "lucide-react";
import { formatClock } from "@/lib/format";
import type { AnalysisEvidence } from "@/lib/interview/analysis";
import type { Moment } from "@/lib/recording/moments";
import { cn } from "@/lib/utils";

export type SeekProps = {
  /** Where the video shows a turn, or null without a video. */
  momentOf: (turnId: string) => Moment | null;
  onSeek: (moment: Moment) => void;
};

export const quoted = (text: string) => `«\u00a0${text}\u00a0»`;

/** A statement, the moments of the video that show it, and the exact words behind it. */
export function Proof({
  label,
  statement,
  evidence,
  discreet = false,
  momentOf,
  onSeek,
}: SeekProps & { label: string; statement: string | null; evidence: AnalysisEvidence[]; discreet?: boolean }) {
  // Two quotes from the same turn are one moment.
  const moments = [...new Set(evidence.map((e) => e.turn_id))].map(momentOf).filter((m): m is Moment => m !== null);
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className={cn("leading-relaxed", discreet && "text-muted-foreground")}>{statement}</span>
        {moments.map((moment, i) => (
          <MomentButton key={i} label={label} moment={moment} number={moments.length > 1 ? i + 1 : null} onSeek={onSeek} />
        ))}
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">{evidence.map((e) => quoted(e.quote)).join(" · ")}</p>
    </div>
  );
}

export function MomentButton({
  label,
  moment,
  number = null,
  onSeek,
}: {
  label: string;
  moment: Moment;
  number?: number | null;
  onSeek: (moment: Moment) => void;
}) {
  const time = formatClock(moment.seconds);
  return (
    <button
      type="button"
      onClick={() => onSeek(moment)}
      title={`Revoir à ${time}`}
      aria-label={`Revoir : ${label}${number ? `, moment ${number}` : ""}, ${time}`}
      className="inline-flex h-7 min-w-7 items-center justify-center gap-1 rounded-full bg-accent px-2 text-xs font-medium text-accent-foreground outline-none transition-colors hover:bg-primary hover:text-primary-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <PlayIcon className="size-3" />
      {number}
    </button>
  );
}
