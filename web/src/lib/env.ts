// Server-only environment getters. Import from route handlers / server components only.
// Never expose these values to the browser and never log them.

function read(...names: string[]): string | undefined {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  return undefined;
}

/** "true"/"false" flag with a default when unset or unreadable. */
function flag(name: string, fallback: boolean): boolean {
  const value = read(name)?.toLowerCase();
  if (value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;
  return fallback;
}

const isProduction = () => process.env.NODE_ENV === "production";

export const env = {
  isProduction,

  // --- Voice: Gemini Live (brain + voice of the interviewer) ---
  geminiApiKey: () => read("GEMINI_API_KEY", "google_api_key"),
  geminiModel: () => read("GEMINI_LIVE_MODEL") ?? "gemini-4-live",
  geminiVoice: () => read("GEMINI_VOICE") ?? "Kore",
  /** Small model for post-call factual report extraction from transcript. */
  geminiReportModel: () => read("GEMINI_REPORT_MODEL") ?? "gemini-3.1-flash-lite",

  // --- Voice: OpenAI Realtime (local / test only; Gemini remains default + production fallback) ---
  openaiApiKey: () => read("OPENAI_API_KEY"),
  /**
   * Which realtime voice stack to try first on `/live`.
   * `openai` = gpt-realtime-2.1-mini (dev only). Anything else = Gemini Live.
   */
  interviewVoiceProvider: () => {
    const v = (read("INTERVIEW_VOICE_PROVIDER") ?? "gemini").toLowerCase();
    return v === "openai" || v === "openai-realtime" ? "openai" : "gemini";
  },

  // --- Face: LiveAvatar (photoreal video, lip-synced on the Gemini audio) ---
  liveAvatarApiKey: () => read("LIVEAVATAR_API_KEY", "liveavatar"),
  liveAvatarAvatarId: () => read("LIVEAVATAR_AVATAR_ID"),
  // Sandbox is the default; only an explicit "false" turns it off.
  liveAvatarSandbox: () => flag("LIVEAVATAR_SANDBOX", true),
  // The sandbox only has the "Wayne" avatar: use a matching voice so face and voice agree.
  /** Voice for the sandbox face (male "Wayne"). GEMINI_VOICE_MALE is Raphaël's name for it. */
  liveAvatarSandboxVoice: () => read("LIVEAVATAR_SANDBOX_VOICE", "GEMINI_VOICE_MALE") ?? "Charon",
  /**
   * Optional hard cap on one avatar session, in seconds (credits are billed per minute).
   * Must not exceed the limit of the LiveAvatar plan, so nothing is sent unless it is set.
   */
  liveAvatarMaxSeconds: () => {
    const n = Number(read("LIVEAVATAR_MAX_SESSION_SECONDS"));
    return Number.isFinite(n) && n >= 60 ? Math.floor(n) : undefined;
  },

  // --- Voice: ElevenLabs Realtime (Lab only) ---
  elevenLabsApiKey: () => read("ELEVENLABS_API_KEY"),
  /** Optional override; Lab picker usually supplies the voice id. */
  elevenLabsVoiceId: () => read("ELEVENLABS_VOICE_ID"),

  // --- Voice: Pipecat baseline bot (Lab only, audio-only) ---
  /** Local Pipecat runner URL (`cd bot && uv run bot.py`). */
  pipecatBotUrl: () => read("PIPECAT_BOT_URL") ?? "http://127.0.0.1:7860",
  /**
   * Lab picker flag. Keys for Deepgram/Cartesia live in `bot/.env`.
   * Default on in local/dev so the two Pipecat modes appear; set PIPECAT_READY=false to hide.
   */
  pipecatReady: () => flag("PIPECAT_READY", !isProduction()),
  /**
   * Deepgram available for Lab STT. Key itself lives in `bot/.env`;
   * set `PIPECAT_DEEPGRAM=true` (or mirror `DEEPGRAM_API_KEY`) in web/.env.local for the picker.
   */
  pipecatDeepgram: () => flag("PIPECAT_DEEPGRAM", Boolean(read("DEEPGRAM_API_KEY"))),

  // --- Face / CVI: Tavus (experimental Fideliance lab only) ---
  tavusApiKey: () => read("TAVUS_API_KEY"),
  /** Master switch for Tavus lab routes (default on when key present, off in production). */
  tavusExperimental: () => flag("TAVUS_EXPERIMENTAL", !isProduction() && Boolean(read("TAVUS_API_KEY"))),
  /** Explicit opt-in if someone enables Tavus on a production deploy (default false). */
  tavusAllowProduction: () => flag("TAVUS_ALLOW_PRODUCTION", false),
  tavusFullPalId: () => read("TAVUS_FULL_PAL_ID"),
  tavusEchoPalId: () => read("TAVUS_ECHO_PAL_ID"),
  /** Signs the transcript that Tavus sends back. Without it, times are approximate. */
  tavusCallbackSecret: () => read("TAVUS_CALLBACK_SECRET"),
  /** Default stock face when lab cookie has none. */
  tavusDefaultFaceId: () => read("TAVUS_DEFAULT_FACE_ID") ?? "r4b03c679d42",

  // --- Data ---
  /** Default true. Set USE_MOCK_DB=false with DATABASE_URL (private PG) or Supabase credentials. */
  useMockDb: () => flag("USE_MOCK_DB", true),
  /** Private PostgreSQL (Option A). Preferred over Supabase when both are set. */
  databaseUrl: () => read("DATABASE_URL"),
  databaseSsl: () => flag("DATABASE_SSL", false),
  supabaseUrl: () => read("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL"),
  supabaseServiceRoleKey: () => read("SUPABASE_SERVICE_ROLE_KEY"),
  /** Keep the mock database in web/.data/store.json between restarts (never on serverless hosts). */
  persistMockDb: () => !process.env.VERCEL && flag("MOCK_DB_PERSIST", true),
  /** Public app origin for absolute branding URLs (e.g. https://siveva.com). */
  publicAppUrl: () => read("PUBLIC_APP_URL", "NEXT_PUBLIC_APP_URL"),

  // --- Interview videos (any S3-compatible provider) ---
  /** Undefined unless every setting is present: the app then offers no recording in production. */
  replayStorage: () => {
    const endpoint = read("REPLAY_S3_ENDPOINT");
    const region = read("REPLAY_S3_REGION");
    const bucket = read("REPLAY_S3_BUCKET");
    const accessKeyId = read("REPLAY_S3_ACCESS_KEY_ID");
    const secretAccessKey = read("REPLAY_S3_SECRET_ACCESS_KEY");
    if (!endpoint || !region || !bucket || !accessKeyId || !secretAccessKey) return undefined;
    return { endpoint, region, bucket, accessKeyId, secretAccessKey };
  },
  /** Protects the daily cleanup route. Without it, the route answers 401. */
  cronSecret: () => read("CRON_SECRET"),

  // --- Accounts ---
  sessionSecret: () => read("SESSION_SECRET"),
  /** One-click sign-in to the seeded demo agency. Off in production unless asked for. */
  demoLogin: () => flag("ALLOW_DEMO_LOGIN", !isProduction()),
  /** Public try-the-interview page was removed. Stays off so no caller can open a public demo session. */
  publicDemo: () => flag("PUBLIC_DEMO", false),

  // --- Email (Resend). Absent key = invitations still create links; email is skipped locally. ---
  resendApiKey: () => read("RESEND_API_KEY"),
  resendFrom: () => read("RESEND_FROM") ?? "Siveva <contact@siveva.com>",
  /** Inbox for public contact / devis forms. */
  contactTo: () => read("CONTACT_TO") ?? "raphaellevy027@gmail.com",
};

export function requireEnv(value: string | undefined, label: string): string {
  if (!value) throw new ConfigError(`${label} manquant côté serveur.`);
  return value;
}

export class ConfigError extends Error {}
