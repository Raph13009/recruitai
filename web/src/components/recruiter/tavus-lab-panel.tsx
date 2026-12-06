"use client";

import { useEffect, useMemo, useState } from "react";
import { FlaskConicalIcon, Loader2Icon, PlayIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { LAB_ELEVENLABS_VOICES } from "@/lib/elevenlabs/voices";
import { OPENAI_VOICES } from "@/lib/interview/openai-voices";
import { VOICES } from "@/lib/interview/voices";
import { SANDBOX_AVATAR } from "@/lib/liveavatar/sandbox";
import {
  deriveLabEngine,
  LAB_ENGINES,
  type LabAvatarProvider,
  type LabPreference,
  type LabVoiceProvider,
} from "@/lib/tavus/lab";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type Face = { id: string; name: string; preview_url: string | null; note?: string; preferred?: boolean };

export function TavusLabPanel() {
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [voiceProvider, setVoiceProvider] = useState<LabVoiceProvider>("elevenlabs");
  const [voiceId, setVoiceId] = useState<string>(LAB_ELEVENLABS_VOICES[0].id);
  const [avatarProvider, setAvatarProvider] = useState<LabAvatarProvider>("liveavatar");
  const [avatarId, setAvatarId] = useState<string>(SANDBOX_AVATAR.id);
  const [tavusFaces, setTavusFaces] = useState<Face[]>([]);
  const [flags, setFlags] = useState({
    openai: false,
    gemini: false,
    elevenlabs: false,
    tavus: false,
    liveavatar: false,
    sandbox: true,
  });

  useEffect(() => {
    void (async () => {
      setLoading(true);
      try {
        const [labRes, tavusRes] = await Promise.all([
          fetch("/api/recruiter/tavus/lab"),
          fetch("/api/recruiter/tavus/faces"),
        ]);
        const lab = (await labRes.json()) as {
          openai?: boolean;
          gemini?: boolean;
          elevenlabs?: boolean;
          tavus?: boolean;
          liveavatar?: boolean;
          liveavatarSandbox?: boolean;
          preference?: LabPreference | null;
        };
        const tavus = (await tavusRes.json()) as { faces?: Face[] };

        setFlags({
          openai: Boolean(lab.openai),
          gemini: Boolean(lab.gemini),
          elevenlabs: Boolean(lab.elevenlabs),
          tavus: Boolean(lab.tavus),
          liveavatar: Boolean(lab.liveavatar),
          sandbox: Boolean(lab.liveavatarSandbox ?? true),
        });
        setTavusFaces((tavus.faces ?? []).filter((f) => Boolean(f.id)));

        const pref = lab.preference;
        if (pref) {
          setVoiceProvider(pref.voiceProvider);
          setVoiceId(
            pref.voiceId ||
              (pref.voiceProvider === "elevenlabs"
                ? LAB_ELEVENLABS_VOICES[0].id
                : pref.voiceProvider === "openai"
                  ? "coral"
                  : "Kore"),
          );
          setAvatarProvider(pref.avatarProvider);
          setAvatarId(pref.avatarId || (pref.avatarProvider === "liveavatar" ? SANDBOX_AVATAR.id : ""));
        } else if (lab.elevenlabs) {
          setVoiceProvider("elevenlabs");
          setVoiceId(LAB_ELEVENLABS_VOICES.find((v) => "personal" in v && v.personal)?.id ?? LAB_ELEVENLABS_VOICES[0].id);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const engine = useMemo(
    () => deriveLabEngine({ voiceProvider, avatarProvider }),
    [voiceProvider, avatarProvider],
  );

  const voiceOptions = useMemo(() => {
    const rows: { provider: LabVoiceProvider; id: string; label: string; disabled?: boolean }[] = [];
    for (const v of LAB_ELEVENLABS_VOICES) {
      const who = "personal" in v && v.personal ? "clone" : v.gender === "f" ? "femme" : "homme";
      rows.push({
        provider: "elevenlabs",
        id: v.id,
        label: `ElevenLabs · ${v.name} · ${who} · ${v.tone}`,
        disabled: !flags.elevenlabs,
      });
    }
    for (const v of OPENAI_VOICES) {
      rows.push({
        provider: "openai",
        id: v.id,
        label: `OpenAI · ${v.id} · ${v.tone}`,
        disabled: !flags.openai,
      });
    }
    for (const v of VOICES) {
      rows.push({
        provider: "gemini",
        id: v.id,
        label: `Gemini · ${v.id} · ${v.tone}`,
        disabled: !flags.gemini,
      });
    }
    rows.push({
      provider: "tavus",
      id: "tavus-auto",
      label: "Tavus Full · voix intégrée à la Face",
      disabled: !flags.tavus,
    });
    return rows;
  }, [flags]);

  const avatarOptions = useMemo(() => {
    const rows: {
      provider: LabAvatarProvider;
      id: string;
      label: string;
      preview?: string | null;
      disabled?: boolean;
    }[] = [];

    rows.push({ provider: "none", id: "none", label: "Sans avatar · audio seul" });

    // Sandbox: only Wayne works. Do not list stock LiveAvatar faces that reject in sandbox.
    if (flags.liveavatar) {
      rows.push({
        provider: "liveavatar",
        id: SANDBOX_AVATAR.id,
        label: flags.sandbox
          ? "LiveAvatar · Wayne (sandbox gratuit · ~1 min)"
          : `LiveAvatar · ${SANDBOX_AVATAR.name}`,
        disabled: false,
      });
    }

    for (const f of tavusFaces.slice(0, 12)) {
      rows.push({
        provider: "tavus",
        id: f.id,
        label: `Tavus · ${f.name}${f.note ? ` · ${f.note}` : ""}`,
        preview: f.preview_url,
        disabled: !flags.tavus,
      });
    }
    return rows;
  }, [flags, tavusFaces]);

  useEffect(() => {
    if (voiceProvider === "tavus") {
      setVoiceId("tavus-auto");
      if (avatarProvider !== "tavus") {
        const first = tavusFaces[0]?.id;
        setAvatarProvider("tavus");
        if (first) setAvatarId(first);
      }
    }
  }, [voiceProvider, avatarProvider, tavusFaces]);

  useEffect(() => {
    if (!avatarId && avatarOptions.length) {
      const firstEnabled = avatarOptions.find((a) => !a.disabled && a.provider !== "none");
      if (firstEnabled) {
        setAvatarProvider(firstEnabled.provider);
        setAvatarId(firstEnabled.id);
      }
    }
  }, [avatarId, avatarOptions]);

  async function startInterview() {
    setStarting(true);
    try {
      const res = await fetch("/api/recruiter/lab/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          voiceProvider,
          voiceId: voiceProvider === "tavus" ? null : voiceId,
          avatarProvider,
          avatarId: avatarProvider === "none" ? null : avatarId,
        }),
      });
      const data = (await res.json()) as { error?: string; link?: string; jobTitle?: string };
      if (!res.ok || !data.link) throw new Error(data.error ?? "Impossible de démarrer.");
      toast.success(`Entretien lab · ${data.jobTitle ?? "poste"}`);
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
          <p className="font-medium">Test rapide voix + avatar</p>
          <p className="text-sm text-muted-foreground">
            Page Lab (pas Settings). Choisis, lance. Les réglages d’agence ne bougent pas.
          </p>
        </div>
      </div>

      <Field>
        <FieldLabel htmlFor="lab-voice">Voix</FieldLabel>
        <select
          id="lab-voice"
          className="h-11 w-full rounded-xl border border-input bg-card px-3 text-sm"
          value={`${voiceProvider}:${voiceId}`}
          onChange={(e) => {
            const [provider, ...rest] = e.target.value.split(":");
            const id = rest.join(":");
            setVoiceProvider(provider as LabVoiceProvider);
            setVoiceId(id);
          }}
        >
          {voiceOptions.map((v) => (
            <option key={`${v.provider}:${v.id}`} value={`${v.provider}:${v.id}`} disabled={v.disabled}>
              {v.label}
              {v.disabled ? " (non configuré)" : ""}
            </option>
          ))}
        </select>
        <FieldDescription>
          ElevenLabs en tête (Matilda, Bella, George, Daniel, Raphael). Préfixe = fournisseur.
        </FieldDescription>
      </Field>

      <Field>
        <FieldLabel>Avatar</FieldLabel>
        <div className="grid max-h-[28rem] gap-2 overflow-y-auto sm:grid-cols-2">
          {avatarOptions.map((a) => {
            const selected = avatarProvider === a.provider && (a.provider === "none" || avatarId === a.id);
            return (
              <button
                key={`${a.provider}:${a.id}`}
                type="button"
                disabled={a.disabled}
                onClick={() => {
                  setAvatarProvider(a.provider);
                  setAvatarId(a.id);
                  // OpenAI / ElevenLabs keep their voice and use Tavus Echo; other voices switch to Tavus Full.
                  if (
                    a.provider === "tavus" &&
                    voiceProvider !== "openai" &&
                    voiceProvider !== "elevenlabs" &&
                    voiceProvider !== "tavus"
                  ) {
                    setVoiceProvider("tavus");
                    setVoiceId("tavus-auto");
                  }
                }}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2 text-left ring-1 ring-border transition disabled:opacity-40",
                  selected && "ring-2 ring-primary bg-accent/40",
                )}
              >
                {a.preview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={a.preview} alt="" className="size-12 shrink-0 rounded-lg object-cover" />
                ) : (
                  <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-muted text-[10px] font-medium text-muted-foreground">
                    {a.provider === "none" ? "Audio" : a.provider === "liveavatar" ? "LA" : "TV"}
                  </span>
                )}
                <span className="min-w-0 text-sm font-medium leading-snug">{a.label}</span>
              </button>
            );
          })}
        </div>
        <FieldDescription>
          Stack : {LAB_ENGINES.find((e) => e.id === engine)?.label ?? engine}
        </FieldDescription>
      </Field>

      <Button type="button" size="lg" className="w-full sm:w-auto" onClick={() => void startInterview()} disabled={starting}>
        {starting ? <Loader2Icon className="animate-spin" /> : <PlayIcon />}
        Démarrer un entretien test
      </Button>
    </div>
  );
}
