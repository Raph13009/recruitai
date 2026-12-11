"use client";

import { useEffect, useMemo, useState } from "react";
import { FlaskConicalIcon, Loader2Icon, PlayIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import {
  LAB_PIPECAT_VOICES,
  LAB_STT_OPTIONS,
  findLabPipecatVoice,
  type LabSttProvider,
} from "@/lib/pipecat/voices";
import { defaultLabTavusFaceId, LAB_TAVUS_FACES } from "@/lib/tavus/faces-shared";
import {
  engineFromPromptMode,
  LAB_ENGINES,
  promptModeFromEngine,
  type LabAvatarProvider,
  type LabPreference,
  type LabPromptMode,
  type LabVoiceProvider,
} from "@/lib/tavus/lab";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type FaceRow = {
  id: string;
  name: string;
  preview_url: string | null;
  note?: string;
};

export function TavusLabPanel() {
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [promptMode, setPromptMode] = useState<LabPromptMode>("recruitai-v1");
  const [sttProvider, setSttProvider] = useState<LabSttProvider>("openai");
  const [voiceId, setVoiceId] = useState<string>(LAB_PIPECAT_VOICES[0].id);
  const [avatarProvider, setAvatarProvider] = useState<LabAvatarProvider>("none");
  const [faceId, setFaceId] = useState<string>(defaultLabTavusFaceId());
  const [faces, setFaces] = useState<FaceRow[]>([]);
  const [estimates, setEstimates] = useState<{
    minutes_5?: { low: number; high: number };
    minutes_10?: { low: number; high: number };
  } | null>(null);
  const [flags, setFlags] = useState({
    openai: false,
    elevenlabs: false,
    deepgram: false,
    pipecat: false,
    tavus: false,
  });

  useEffect(() => {
    void (async () => {
      setLoading(true);
      try {
        const [labRes, facesRes] = await Promise.all([
          fetch("/api/recruiter/tavus/lab"),
          fetch("/api/recruiter/tavus/faces"),
        ]);
        const lab = (await labRes.json()) as {
          openai?: boolean;
          elevenlabs?: boolean;
          deepgram?: boolean;
          pipecat?: boolean;
          tavus?: boolean;
          preference?: LabPreference | null;
        };
        const facesJson = (await facesRes.json()) as {
          configured?: boolean;
          faces?: FaceRow[];
          estimates?: {
            minutes_5?: { low: number; high: number };
            minutes_10?: { low: number; high: number };
          };
        };
        setFlags({
          openai: Boolean(lab.openai),
          elevenlabs: Boolean(lab.elevenlabs),
          deepgram: Boolean(lab.deepgram),
          pipecat: Boolean(lab.pipecat),
          tavus: Boolean(lab.tavus ?? facesJson.configured),
        });
        const available =
          facesJson.faces?.filter((f) => LAB_TAVUS_FACES.some((lab) => lab.id === f.id)) ?? [];
        setFaces(available.length ? available : [...LAB_TAVUS_FACES.map((f) => ({ ...f, preview_url: null }))]);
        setEstimates(facesJson.estimates ?? null);

        const pref = lab.preference;
        if (pref) {
          setPromptMode(promptModeFromEngine(pref.engine));
          setSttProvider(pref.sttProvider ?? "openai");
          setVoiceId(findLabPipecatVoice(pref.voiceId).id);
          setAvatarProvider(pref.avatarProvider === "tavus" ? "tavus" : "none");
          if (pref.faceId) setFaceId(pref.faceId);
        } else if (lab.deepgram) {
          setSttProvider("deepgram");
        }
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const voice = useMemo(() => findLabPipecatVoice(voiceId), [voiceId]);
  const engine = engineFromPromptMode(promptMode);
  const tavusMode = avatarProvider === "tavus";

  const voiceDisabled = (provider: LabVoiceProvider) => {
    if (!flags.pipecat) return true;
    if (provider === "openai") return !flags.openai;
    return !flags.elevenlabs;
  };

  const sttDisabled = (provider: LabSttProvider) => {
    if (!flags.pipecat) return true;
    if (provider === "deepgram") return !flags.deepgram;
    return !flags.openai;
  };

  async function startInterview() {
    setStarting(true);
    try {
      const res = await fetch("/api/recruiter/lab/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          promptMode,
          sttProvider,
          voiceProvider: voice.ttsProvider,
          voiceId: voice.id,
          avatarProvider,
          faceId: tavusMode ? faceId : null,
          avatarId: null,
        }),
      });
      const data = (await res.json()) as { error?: string; link?: string; jobTitle?: string };
      if (!res.ok || !data.link) throw new Error(data.error ?? "Impossible de démarrer.");
      toast.success(
        tavusMode
          ? `Lab Tavus · ${faces.find((f) => f.id === faceId)?.name ?? "avatar"} · ${data.jobTitle ?? "test"}`
          : `Lab Pipecat · ${data.jobTitle ?? "test"}`,
      );
      window.location.href = data.link;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erreur");
      setStarting(false);
    }
  }

  if (loading) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2Icon className="size-4 animate-spin" /> Chargement du lab…
      </p>
    );
  }

  const canStart = tavusMode
    ? flags.tavus && Boolean(faceId)
    : flags.pipecat && !voiceDisabled(voice.ttsProvider) && !sttDisabled(sttProvider);

  return (
    <div className="space-y-8">
      <div className="flex items-start gap-3">
        <FlaskConicalIcon className="mt-0.5 size-5 text-primary" />
        <div>
          <p className="font-medium">Lab Pipecat / Tavus</p>
          <p className="text-sm text-muted-foreground">
            Audio Pipecat, ou Tavus Full · Audrey / Thomas · rien n’est sauvegardé.
          </p>
        </div>
      </div>

      <Field>
        <FieldLabel>Mode</FieldLabel>
        <div className="grid gap-2 sm:grid-cols-2">
          {(
            [
              { mode: "reference" as const, title: "Reference", hint: "Prompt quickstart officiel" },
              {
                mode: "recruitai-v1" as const,
                title: "RecruitAI V1 · Fideliance",
                hint: "Audrey · Collaborateur Comptable Baulne",
              },
            ] as const
          ).map((opt) => (
            <button
              key={opt.mode}
              type="button"
              onClick={() => setPromptMode(opt.mode)}
              className={cn(
                "rounded-xl px-3 py-3 text-left ring-1 ring-border transition",
                promptMode === opt.mode && "ring-2 ring-primary bg-accent/40",
              )}
            >
              <span className="block text-sm font-medium">{opt.title}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{opt.hint}</span>
            </button>
          ))}
        </div>
      </Field>

      <Field>
        <FieldLabel>Avatar</FieldLabel>
        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setAvatarProvider("none")}
            className={cn(
              "rounded-xl px-3 py-3 text-left ring-1 ring-border transition",
              !tavusMode && "ring-2 ring-primary bg-accent/40",
            )}
          >
            <span className="block text-sm font-medium">Audio seul</span>
            <span className="mt-0.5 block text-xs text-muted-foreground">Pipecat · STT / TTS au choix</span>
          </button>
          <button
            type="button"
            disabled={!flags.tavus}
            onClick={() => setAvatarProvider("tavus")}
            className={cn(
              "rounded-xl px-3 py-3 text-left ring-1 ring-border transition disabled:opacity-40",
              tavusMode && "ring-2 ring-primary bg-accent/40",
            )}
          >
            <span className="block text-sm font-medium">Tavus Full</span>
            <span className="mt-0.5 block text-xs text-muted-foreground">
              {flags.tavus ? "Visage + voix Tavus (minutes facturées)" : "TAVUS_API_KEY manquant"}
            </span>
          </button>
        </div>
        {tavusMode && estimates?.minutes_5 ? (
          <FieldDescription>
            Estimation ~${estimates.minutes_5.low}–${estimates.minutes_5.high} / 5 min · solde sur le dashboard
            Tavus.
          </FieldDescription>
        ) : null}
      </Field>

      {tavusMode ? (
        <Field>
          <FieldLabel>Face</FieldLabel>
          <div className="grid gap-2 sm:grid-cols-2">
            {faces.map((f) => {
              const selected = faceId === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFaceId(f.id)}
                  className={cn(
                    "flex items-center gap-3 rounded-xl px-3 py-3 text-left ring-1 ring-border transition",
                    selected && "ring-2 ring-primary bg-accent/40",
                  )}
                >
                  {f.preview_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={f.preview_url}
                      alt=""
                      className="size-12 shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-muted text-xs">
                      {f.name.slice(0, 1)}
                    </span>
                  )}
                  <span>
                    <span className="block text-sm font-medium">{f.name}</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {f.note ?? (f.name === "Audrey" ? "Pro · naturelle" : "Pro · masculin")}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </Field>
      ) : (
        <>
          <Field>
            <FieldLabel>STT (écoute)</FieldLabel>
            <div className="grid gap-2 sm:grid-cols-2">
              {LAB_STT_OPTIONS.map((opt) => {
                const disabled = sttDisabled(opt.id);
                const selected = sttProvider === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => setSttProvider(opt.id)}
                    className={cn(
                      "rounded-xl px-3 py-3 text-left ring-1 ring-border transition disabled:opacity-40",
                      selected && "ring-2 ring-primary bg-accent/40",
                    )}
                  >
                    <span className="block text-sm font-medium">{opt.title}</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {disabled ? "Clé API manquante" : opt.hint}
                    </span>
                  </button>
                );
              })}
            </div>
          </Field>

          <Field>
            <FieldLabel>Voix (TTS)</FieldLabel>
            <div className="grid gap-2 sm:grid-cols-2">
              {LAB_PIPECAT_VOICES.map((v) => {
                const disabled = voiceDisabled(v.ttsProvider);
                const selected = voiceId === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => setVoiceId(v.id)}
                    className={cn(
                      "rounded-xl px-3 py-3 text-left ring-1 ring-border transition disabled:opacity-40",
                      selected && "ring-2 ring-primary bg-accent/40",
                    )}
                  >
                    <span className="block text-sm font-medium">{v.label}</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {disabled
                        ? "Clé API manquante"
                        : v.ttsProvider === "openai"
                          ? "TTS OpenAI"
                          : "TTS ElevenLabs"}
                    </span>
                  </button>
                );
              })}
            </div>
            <FieldDescription>
              {LAB_ENGINES.find((e) => e.id === engine)?.label ?? engine} · STT{" "}
              {sttProvider === "deepgram" ? "Deepgram" : "OpenAI"} · LLM OpenAI
            </FieldDescription>
          </Field>
        </>
      )}

      <Button
        type="button"
        size="lg"
        className="w-full sm:w-auto"
        onClick={() => void startInterview()}
        disabled={starting || !canStart}
      >
        {starting ? <Loader2Icon className="animate-spin" /> : <PlayIcon />}
        Démarrer
      </Button>
    </div>
  );
}
