# Pipecat Baseline — RecruitAI

Reference document for all future voice iterations. Every change to the
conversational voice stack must be comparable to this baseline.

## Official source

| Item | Value |
| --- | --- |
| Documentation | https://docs.pipecat.ai/getting-started/quickstart |
| Scaffold | `pipecat init quickstart` (Pipecat CLI) |
| Upstream template | https://github.com/pipecat-ai/pipecat-quickstart (archived; CLI is canonical) |
| Framework | `pipecat-ai==1.18.0` (pinned in `bot/pyproject.toml` + `bot/uv.lock`) |
| Client SDKs | `@pipecat-ai/client-js@1.18.0`, `@pipecat-ai/small-webrtc-transport@1.11.4` |

### Demo identification

The exact hosted demo the product owner tried is **not** recorded in this repo.
We therefore freeze the **official documented quickstart** as the baseline:

> Cascade pipeline: Silero VAD → Deepgram STT → OpenAI Responses (`gpt-4.1`) →
> Cartesia TTS, over SmallWebRTC, with RTVI client ready handshake.

This is **not** claimed to be bit-identical to any cloud playground recording.
It is the documented reference path from Pipecat docs + `pipecat init quickstart`.

## Pipeline

```
transport.input()
  → DeepgramSTTService
  → LLMContextAggregatorPair (user, SileroVADAnalyzer)
  → OpenAIResponsesLLMService
  → CartesiaTTSService
  → transport.output()
  → LLMContextAggregatorPair (assistant)
```

Managed by `PipelineWorker` + `WorkerRunner` (Pipecat 1.18 API).

Opening: on RTVI `on_client_ready`, queue a developer message + `LLMRunFrame`.
Disconnect: `on_client_disconnected` → `runner.cancel()`.

## Model & voice

| Layer | Provider | Setting |
| --- | --- | --- |
| STT | Deepgram | API key via `DEEPGRAM_API_KEY` |
| LLM | OpenAI Responses | `OPENAI_MODEL=gpt-4.1` (default) |
| TTS | Cartesia | voice `86e30c1d-714b-4074-a1f2-1cb6b552fb49` |
| VAD | Silero | `SileroVADAnalyzer()` (framework default) |
| Transport | SmallWebRTC | audio in/out enabled; optional Daily |

No ElevenLabs, no Tavus, no LiveAvatar, no avatar video in this baseline.

## Original system instruction (`pipecat-reference`)

Copied verbatim from the official quickstart scaffold — do not edit in place:

```
You are a helpful assistant in a voice conversation. Your responses will be spoken aloud, so avoid emojis, bullet points, or other formatting that can't be spoken. Respond to what the user said in a creative, helpful, and brief way.
```

Opening developer cue:

```
Start by concisely introducing yourself.
```

Source file: `bot/prompts.py` → `REFERENCE_SYSTEM_INSTRUCTION`.

## RecruitAI V1 instructions (`pipecat-recruitai-v1`)

Same audio pipeline. Instructions live only in `bot/prompts.py`
(`RECRUITAI_V1_PERMANENT` + job/objectives/opening injection). Structure:

1. Identity  
2. Personality  
3. Speaking Style  
4. Listening Behavior  
5. Follow-up Questions  
6. Guardrails (compliance)  
7. Ending  
8. Interview Objectives (session)  
9. Job context (session)  
10. Conversation Flow  

Permanent rules are separated from job facts and objectives.

## Audio / VAD / turn-taking

| Concern | Baseline behaviour |
| --- | --- |
| VAD | Silero via `LLMUserAggregatorParams(vad_analyzer=SileroVADAnalyzer())` |
| Turn end | Framework user aggregator (silence / VAD) — no custom RecruitAI logic |
| Interruptions | Native Pipecat cascade interruption (user speech cuts TTS) |
| Metrics | `PipelineParams(enable_metrics=True, enable_usage_metrics=True)` |
| Streaming | Cartesia + OpenAI Responses streaming as configured by Pipecat services |

No custom buffering or premature-optimization knobs.

## Lab modes

| Lab engine id | Bot `request_data.mode` | Avatar |
| --- | --- | --- |
| `pipecat_reference` | `reference` | none |
| `pipecat_recruitai_v1` | `recruitai-v1` | none |

Frontend: `/recruiter/lab` → voice picker → cookie → `/recruiter/lab/run` →
`POST /api/lab/live` → `@pipecat-ai/client-js` + SmallWebRTC →
`POST {PIPECAT_BOT_URL}/api/offer` with `requestData.mode`.

Existing OpenAI / Gemini / ElevenLabs / Tavus / LiveAvatar stacks are unchanged.

## Differences vs a pure CLI quickstart

| Topic | Difference |
| --- | --- |
| Package layout | Lives under `bot/` inside RecruitAI |
| Dual mode | `request_data.mode` selects reference vs recruitai-v1 |
| Client UI | RecruitAI Lab (Next.js), not only `/client` prebuilt |
| Prompt V1 | RecruitAI interview instructions (reference prompt untouched) |
| Cloud deploy files | Dockerfile / pcc-deploy.toml kept from scaffold; not required for Lab |

## Dependencies

Python (`bot/`):

```
pipecat-ai[cartesia,daily,deepgram,openai,runner,silero,webrtc]==1.18.0
pipecatcloud
```

Lockfile: `bot/uv.lock`.

Web:

```
@pipecat-ai/client-js@1.18.0
@pipecat-ai/small-webrtc-transport@1.11.4
```

## Secrets (do not commit)

`bot/.env`:

- `DEEPGRAM_API_KEY`
- `OPENAI_API_KEY`
- `CARTESIA_API_KEY`
- optional `CARTESIA_VOICE_ID`, `OPENAI_MODEL`, `PIPECAT_MODE`

`web/.env.local`:

- `PIPECAT_BOT_URL` (default `http://127.0.0.1:7860`)
- `PIPECAT_READY` (default on outside production)

**Do not burn paid Deepgram/Cartesia/OpenAI credits without an approved budget.**

## Reproduce

```bash
# 1. Bot
cd bot
uv sync
cp .env.example .env   # fill keys
uv run bot.py
# → http://127.0.0.1:7860/client  (optional prebuilt UI)
# → POST /api/offer               (Lab)

# 2. Web
cd web
npm install
# ensure PIPECAT_READY is not false
npm run dev
# → /recruiter/lab → choose Pipecat Reference or Pipecat RecruitAI V1 → audio only
```

Sanity checks without API spend:

```bash
cd bot && .venv/bin/python -c "from bot import resolve_mode; assert resolve_mode({'mode':'reference'})=='reference'"
cd web && npm test -- src/lib/tavus/lab.test.ts
```

## Test results (as of this baseline)

| Check | Result |
| --- | --- |
| `pipecat-ai` import / version 1.18.0 | OK |
| Mode resolution + prompt split | OK |
| Lab `deriveLabEngine` / cookie parse (incl. Pipecat audio-only) | OK |
| End-to-end spoken call | **Not run here** — requires Deepgram + Cartesia + OpenAI keys and budget approval |

## Change policy

1. Keep `pipecat-reference` instruction text frozen.  
2. Prefer changing `recruitai-v1` prompts or adding a new mode over mutating the reference.  
3. Pin dependency versions before claiming a new baseline.  
4. Update this document whenever the frozen stack changes (version, voice, VAD, transport).
