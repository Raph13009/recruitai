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
import {
  engineFromPromptMode,
  LAB_ENGINES,
  promptModeFromEngine,
  type LabPreference,
  type LabPromptMode,
  type LabVoiceProvider,
} from "@/lib/tavus/lab";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export function TavusLabPanel() {
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [promptMode, setPromptMode] = useState<LabPromptMode>("recruitai-v1");
  const [sttProvider, setSttProvider] = useState<LabSttProvider>("openai");
  const [voiceId, setVoiceId] = useState<string>(LAB_PIPECAT_VOICES[0].id);
  const [flags, setFlags] = useState({
    openai: false,
    elevenlabs: false,
    deepgram: false,
    pipecat: false,
  });

  useEffect(() => {
    void (async () => {
      setLoading(true);
      try {
        const labRes = await fetch("/api/recruiter/tavus/lab");
        const lab = (await labRes.json()) as {
          openai?: boolean;
          elevenlabs?: boolean;
          deepgram?: boolean;
          pipecat?: boolean;
          preference?: LabPreference | null;
        };
        setFlags({
          openai: Boolean(lab.openai),
          elevenlabs: Boolean(lab.elevenlabs),
          deepgram: Boolean(lab.deepgram),
          pipecat: Boolean(lab.pipecat),
        });
        const pref = lab.preference;
        if (pref) {
          setPromptMode(promptModeFromEngine(pref.engine));
          setSttProvider(pref.sttProvider ?? "openai");
          setVoiceId(findLabPipecatVoice(pref.voiceId).id);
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
          avatarProvider: "none",
          avatarId: null,
        }),
      });
      const data = (await res.json()) as { error?: string; link?: string; jobTitle?: string };
      if (!res.ok || !data.link) throw new Error(data.error ?? "Impossible de démarrer.");
      toast.success(`Lab Pipecat · ${data.jobTitle ?? "test"}`);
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

  return (
    <div className="space-y-8">
      <div className="flex items-start gap-3">
        <FlaskConicalIcon className="mt-0.5 size-5 text-primary" />
        <div>
          <p className="font-medium">Lab Pipecat</p>
          <p className="text-sm text-muted-foreground">
            Orchestration Pipecat uniquement · audio · rien n’est sauvegardé.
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
                  {disabled ? "Clé API manquante" : v.ttsProvider === "openai" ? "TTS OpenAI" : "TTS ElevenLabs"}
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

      <Button
        type="button"
        size="lg"
        className="w-full sm:w-auto"
        onClick={() => void startInterview()}
        disabled={
          starting ||
          !flags.pipecat ||
          voiceDisabled(voice.ttsProvider) ||
          sttDisabled(sttProvider)
        }
      >
        {starting ? <Loader2Icon className="animate-spin" /> : <PlayIcon />}
        Démarrer
      </Button>
    </div>
  );
}
