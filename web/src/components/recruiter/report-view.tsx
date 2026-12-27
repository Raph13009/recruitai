import { MomentButton } from "@/components/recruiter/proof";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { TranscriptTurn } from "@/lib/db/types";
import type { Moment } from "@/lib/recording/moments";
import { cn } from "@/lib/utils";

/** The conversation, as text. Each turn plays its moment when a video shows it. */
export function TranscriptView({
  turns,
  persona,
  momentOf,
  onSeek,
  className,
}: {
  turns: TranscriptTurn[];
  persona: string;
  momentOf?: (turnId: string) => Moment | null;
  onSeek?: (moment: Moment) => void;
  className?: string;
}) {
  return (
    <Card className={cn("flex flex-col overflow-hidden", turns.length > 0 && "h-[min(75vh,44rem)]", className)}>
      <CardHeader className="shrink-0">
        <CardTitle className="display text-2xl font-semibold">Transcription</CardTitle>
        <CardDescription>
          {turns.length ? `${turns.length} prises de parole.` : "Aucune prise de parole enregistrée."}
        </CardDescription>
      </CardHeader>
      {turns.length > 0 && (
        <CardContent className="min-h-0 flex-1 overflow-y-auto pr-3">
          <ol className="space-y-3">
            {turns.map((turn) => {
              const agent = turn.role === "agent";
              const speaker = agent ? `${persona} · IA` : "Candidat";
              const moment = momentOf?.(turn.id) ?? null;
              return (
                <li key={turn.id} className={cn("flex items-center gap-2", agent ? "justify-start" : "flex-row-reverse justify-start")}>
                  <div
                    className={cn(
                      "max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed",
                      agent ? "rounded-tl-sm bg-muted" : "rounded-tr-sm bg-primary text-primary-foreground",
                    )}
                  >
                    <p className={cn("mb-0.5 text-[11px] font-semibold uppercase tracking-wider", agent ? "text-primary" : "text-primary-foreground/75")}>
                      {speaker}
                    </p>
                    {turn.text}
                  </div>
                  {moment && onSeek && <MomentButton label={speaker} moment={moment} onSeek={onSeek} />}
                </li>
              );
            })}
          </ol>
        </CardContent>
      )}
    </Card>
  );
}
