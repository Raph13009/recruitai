# RecruitAI Pipecat bot

Isolated voice engine based on the official Pipecat quickstart
(`pipecat init quickstart`, Pipecat **1.18.0**).

## Stack (baseline)

| Layer | Service | Default |
| --- | --- | --- |
| Transport | SmallWebRTC (local) / Daily (optional) | WebRTC audio in/out |
| VAD | Silero | via `LLMUserAggregatorParams` |
| STT | Deepgram | realtime |
| LLM | OpenAI Responses | `gpt-4.1` |
| TTS | Cartesia | voice `86e30c1d-714b-4074-a1f2-1cb6b552fb49` |

## Modes

Pass `request_data.mode` from the Lab client (or set `PIPECAT_MODE`):

- `reference` — exact official system instruction
- `recruitai-v1` — same pipeline, RecruitAI interview instructions in `prompts.py`

## Run

```bash
cd bot
uv sync
cp .env.example .env   # fill DEEPGRAM_API_KEY, OPENAI_API_KEY, CARTESIA_API_KEY
uv run bot.py
# → http://127.0.0.1:7860/client  (prebuilt UI)
# → POST http://127.0.0.1:7860/api/offer  (Lab client)
```

See `docs/PIPECAT_BASELINE.md` for the frozen reference.
