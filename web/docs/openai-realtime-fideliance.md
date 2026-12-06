# OpenAI Realtime (Fideliance prep)

Local-only experiment. Production stays on **Gemini Live**.

## Compatibility with LiveAvatar Lite

| Path | Format | LiveAvatar `agent.speak` |
| --- | --- | --- |
| Gemini Live | PCM16 24 kHz | Yes (current) |
| OpenAI Realtime **WebSocket** | PCM16 24 kHz | Yes |
| OpenAI Realtime **WebRTC** | Opus media track | No (needs decode bridge) |

We therefore use **WebSocket PCM**, not WebRTC, so the same LiveAvatar Lite pipeline works.

## Enable locally

In `web/.env.local` (never commit):

```bash
OPENAI_API_KEY=sk-...
INTERVIEW_VOICE_PROVIDER=openai
```

Restart `npm run dev`. Check `/api/health` → `interview_voice_provider: "openai"`.

Gemini is used automatically as fallback if OpenAI fails.

## Metrics

- Latency samples: end of candidate speech → first agent audio chunk
- Cost: from Realtime `response.done` usage × list prices for `gpt-realtime-2.1-mini`
- Report: `GET /api/dev/openai-realtime-report`

## Fallback

If OpenAI fails (missing key, API error), `/api/sessions/.../live` returns Gemini Live unchanged.
