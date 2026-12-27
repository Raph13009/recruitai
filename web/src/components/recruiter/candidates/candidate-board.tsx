"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Columns3Icon, ListIcon, SearchIcon, UsersIcon } from "lucide-react";
import { moveApplication } from "@/app/actions/candidates";
import { AddCandidate } from "@/components/recruiter/candidates/add-candidate";
import { BoardList } from "@/components/recruiter/candidates/board-list";
import { CandidatePanel } from "@/components/recruiter/candidates/candidate-panel";
import { cardButtonId, panelLinkButtonId, type CardActions } from "@/components/recruiter/candidates/card-menu";
import { ImportCvs } from "@/components/recruiter/candidates/import-cvs";
import { InterviewLinkDialog } from "@/components/recruiter/candidates/interview-link-button";
import { Kanban } from "@/components/recruiter/candidates/kanban";
import { reportError, settle } from "@/components/recruiter/candidates/use-action";
import { useRefreshWhile } from "@/components/recruiter/candidates/use-refresh-while";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { applyMoves, dropSaved, finishMove, matchesSearch, NO_MOVES, sortCards, startMove, type Sort } from "@/lib/ats/board";
import { STAGE_LABELS } from "@/lib/ats/stages";
import type { BoardCard } from "@/lib/ats/views";
import { cn } from "@/lib/utils";

const VIEWS = [
  { id: "kanban", label: "Kanban", icon: Columns3Icon },
  { id: "liste", label: "Liste", icon: ListIcon },
];

function setParam(name: string, value: string, byDefault: string) {
  const url = new URL(window.location.href);
  if (value === byDefault) url.searchParams.delete(name);
  else url.searchParams.set(name, value);
  // The data is already here: the URL changes without asking the server again.
  window.history.replaceState(null, "", url);
}

/** The candidates of a job, of every job, or the spontaneous applications when there is no job. */
export function CandidateBoard({
  cards,
  job,
  allJobs = false,
}: {
  cards: BoardCard[];
  job: { id: string; open: boolean } | null;
  /** Agency board: each card keeps its own job, and the title is shown. */
  allJobs?: boolean;
}) {
  const params = useSearchParams();
  const list = params.get("vue") === "liste";
  const sort: Sort = params.get("tri") === "date" ? "date" : "matching";
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [linkId, setLinkId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState({ text: "", count: 0 });
  const [moves, setMoves] = useState(NO_MOVES);
  const lastMove = useRef(0);

  const [known, setKnown] = useState(cards);
  if (known !== cards) {
    setKnown(cards);
    setMoves(dropSaved(moves));
  }

  const shown = useMemo(
    () => applyMoves(cards, moves).filter((card) => matchesSearch(card.candidate, search)),
    [cards, moves, search],
  );
  const latest = useRef(shown);
  useEffect(() => {
    latest.current = shown;
  }, [shown]);

  const jobOpen = job?.open;
  const actions = useMemo(
    (): CardActions => ({
      job: allJobs || jobOpen === undefined ? null : { open: jobOpen },
      onOpen: setOpenId,
      onCreateLink: setLinkId,
      onMove: async (applicationId, stage) => {
        const id = ++lastMove.current;
        const name = latest.current.find((card) => card.applicationId === applicationId)?.candidate.label;
        const announce = (text: string) =>
          setAnnouncement(({ count }) => ({ text: `${name ?? "Candidat"} : ${text}`, count: count + 1 }));
        announce(`étape « ${STAGE_LABELS[stage]} ».`);
        setMoves((current) => startMove(current, applicationId, stage, id));
        const result = await settle(moveApplication(applicationId, stage));
        setMoves((current) => finishMove(current, applicationId, id, result.ok));
        if (result.ok) return;
        reportError(result);
        announce("déplacement refusé, retour à l’étape précédente.");
      },
    }),
    [allJobs, jobOpen],
  );
  useRefreshWhile(cards.filter((card) => card.match.state === "pending").map((card) => card.applicationId));

  const closed = jobOpen === false;
  const find = (id: string | null) => shown.find((card) => card.applicationId === id);
  const opened = find(openId);
  const linked = find(linkId);

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Affichage" className="flex rounded-lg bg-secondary p-0.5">
          {VIEWS.map(({ id, label, icon: Icon }) => {
            const pressed = (id === "liste") === list;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={pressed}
                onClick={() => setParam("vue", id, "kanban")}
                className={cn(
                  "inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-9",
                  pressed ? "bg-card shadow-xs" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-4" /> {label}
              </button>
            );
          })}
        </div>
        {list && (
          <NativeSelect aria-label="Trier par" value={sort} onChange={(event) => setParam("tri", event.target.value, "matching")}>
            <NativeSelectOption value="matching">Trier par matching</NativeSelectOption>
            <NativeSelectOption value="date">Trier par date</NativeSelectOption>
          </NativeSelect>
        )}
        <div className="relative min-w-40 flex-1 sm:max-w-xs">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Nom ou e-mail"
            aria-label="Rechercher un candidat par nom ou e-mail"
            className="bg-card pl-8 pointer-coarse:h-10"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          {closed && (
            <p id="ajout-ferme" className="text-sm text-muted-foreground max-sm:w-full">
              Ce poste n’est pas ouvert : vous ne pouvez pas y ajouter de candidats.
            </p>
          )}
          <AddCandidate jobId={allJobs ? undefined : job?.id} blockedBy={closed ? "ajout-ferme" : undefined} />
          <ImportCvs jobId={allJobs ? undefined : job?.id} blockedBy={closed ? "ajout-ferme" : undefined} />
        </div>
      </div>

      {!cards.length ? (
        <Empty className="border bg-card/50">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <UsersIcon />
            </EmptyMedia>
            <EmptyTitle>
              {allJobs ? "Aucun candidat" : job ? "Aucun candidat pour ce poste" : "Aucune candidature spontanée"}
            </EmptyTitle>
            <EmptyDescription>
              {closed
                ? "Le poste n’est pas ouvert."
                : allJobs || job
                  ? "Importez des CV ou ajoutez une adresse e-mail pour commencer."
                  : "Les candidats ajoutés sans poste apparaissent ici."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : !shown.length ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Aucun candidat ne correspond à cette recherche.</p>
      ) : list ? (
        <div className={allJobs ? "max-h-[min(40rem,70dvh)] overflow-y-auto" : "max-h-[min(28rem,50dvh)] overflow-y-auto"}>
          <BoardList cards={sortCards(shown, sort)} actions={actions} showJob={allJobs} />
        </div>
      ) : (
        <Kanban cards={shown} actions={actions} showJob={allJobs} tall={allJobs} />
      )}

      <p aria-live="polite" className="sr-only">
        {/* A new element each time: the same sentence twice is read twice. */}
        <span key={announcement.count}>{announcement.text}</span>
      </p>
      {opened && <CandidatePanel card={opened} actions={actions} onClose={() => setOpenId(null)} />}
      {linked && (
        <InterviewLinkDialog
          key={linked.applicationId}
          target={{ applicationId: linked.applicationId, candidate: linked.candidate }}
          openerId={(opened ? panelLinkButtonId : cardButtonId)(linked.applicationId)}
          onClose={() => setLinkId(null)}
        />
      )}
    </div>
  );
}
