#
# Copyright (c) 2024–2025, Daily
#
# SPDX-License-Identifier: BSD 2-Clause License
#

"""RecruitAI Pipecat Lab voice engine.

Cascade orchestration (STT → LLM → TTS) with selectable STT/TTS:
- STT: Deepgram or OpenAI Realtime (from Lab request_data)
- OpenAI Responses LLM
- TTS: OpenAI Realtime or ElevenLabs (from Lab request_data)

Modes (``request_data.mode`` / ``PIPECAT_MODE``):
- ``reference``: official quickstart system instruction
- ``recruitai-v1``: RecruitAI interview instructions

Run::

    uv run bot.py
"""

from __future__ import annotations

import os
from typing import Any

from dotenv import load_dotenv
from loguru import logger
from pipecat.audio.vad.silero import SileroVADAnalyzer
from pipecat.frames.frames import LLMRunFrame
from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.worker import PipelineParams, PipelineWorker
from pipecat.processors.aggregators.llm_context import LLMContext
from pipecat.processors.aggregators.llm_response_universal import (
    LLMContextAggregatorPair,
    LLMUserAggregatorParams,
)
from pipecat.runner.types import RunnerArguments
from pipecat.runner.utils import create_transport
from pipecat.services.deepgram.stt import DeepgramSTTService
from pipecat.services.elevenlabs.tts import ElevenLabsTTSService
from pipecat.services.openai.responses.llm import OpenAIResponsesLLMService
from pipecat.services.openai.stt import OpenAIRealtimeSTTService
from pipecat.services.openai.tts import OpenAIRealtimeTTSService
from pipecat.transcriptions.language import Language
from pipecat.transports.base_transport import BaseTransport, TransportParams
from pipecat.transports.daily.transport import DailyParams
from pipecat.workers.runner import WorkerRunner

from prompts import (
    DEFAULT_LAB_JOB_SHEET,
    DEFAULT_LAB_OBJECTIVES,
    DEFAULT_LAB_OPENING,
    REFERENCE_OPENING_DEVELOPER,
    REFERENCE_SYSTEM_INSTRUCTION,
    RECRUITAI_V1_OPENING_DEVELOPER,
    build_recruitai_v1_system_instruction,
)

load_dotenv(override=True)

DEFAULT_OPENAI_MODEL = "gpt-4.1"
DEFAULT_OPENAI_TTS_VOICE = "marin"
DEFAULT_ELEVENLABS_VOICE = "XrExE9yKIg1WjnnlVkGX"

MODE_ALIASES = {
    "reference": "reference",
    "pipecat-reference": "reference",
    "pipecat_reference": "reference",
    "recruitai-v1": "recruitai-v1",
    "pipecat-recruitai-v1": "recruitai-v1",
    "pipecat_recruitai_v1": "recruitai-v1",
    "recruitai": "recruitai-v1",
}


def coerce_request_body(body: Any) -> dict[str, Any]:
    """Normalize WebRTC runner body (flat prefs, or nested requestData)."""
    if not isinstance(body, dict):
        return {}
    nested = body.get("request_data") or body.get("requestData")
    if isinstance(nested, dict) and not any(
        k in body for k in ("mode", "tts_provider", "ttsProvider", "voice_id", "voiceId")
    ):
        return nested
    return body


def resolve_mode(body: Any, env_fallback: str | None = None) -> str:
    body = coerce_request_body(body)
    raw: str | None = None
    if isinstance(body, dict):
        raw = body.get("mode") or body.get("PIPECAT_MODE")
    if not raw:
        raw = env_fallback or os.getenv("PIPECAT_MODE", "reference")
    key = str(raw).strip().lower()
    mode = MODE_ALIASES.get(key)
    if mode is None:
        logger.warning(f"Unknown PIPECAT mode {raw!r}; falling back to reference")
        return "reference"
    return mode


def resolve_stt_provider(body: Any) -> str:
    """Return stt provider from WebRTC request_data / env (openai | deepgram)."""
    body = coerce_request_body(body)
    raw: str | None = None
    if isinstance(body, dict):
        raw = body.get("stt_provider") or body.get("sttProvider")
    if not raw:
        raw = os.getenv("PIPECAT_STT") or os.getenv("STT_PROVIDER") or "openai"
    key = str(raw).strip().lower()
    if key in {"deepgram", "dg"}:
        return "deepgram"
    return "openai"


def resolve_tts_choice(body: Any) -> tuple[str, str]:
    """Return (tts_provider, voice_id) from WebRTC request_data / env."""
    body = coerce_request_body(body)
    provider = "openai"
    voice_id = os.getenv("OPENAI_TTS_VOICE") or DEFAULT_OPENAI_TTS_VOICE
    if isinstance(body, dict):
        raw_provider = (
            body.get("tts_provider") or body.get("ttsProvider") or body.get("voice_provider")
        )
        raw_voice = body.get("voice_id") or body.get("voiceId")
        if raw_provider:
            p = str(raw_provider).strip().lower()
            if p in {"openai", "elevenlabs"}:
                provider = p
        if raw_voice:
            voice_id = str(raw_voice).strip()
    if provider == "elevenlabs":
        # Avoid feeding OpenAI voice names (marin/ash) into ElevenLabs.
        if not voice_id or voice_id.lower() in {"marin", "ash", "alloy", "coral", "sage", "verse"}:
            voice_id = os.getenv("ELEVENLABS_VOICE_ID") or DEFAULT_ELEVENLABS_VOICE
    elif not voice_id:
        voice_id = DEFAULT_OPENAI_TTS_VOICE
    return provider, voice_id


def system_instruction_for(mode: str, body: Any) -> tuple[str, str]:
    if mode == "recruitai-v1":
        job_sheet = DEFAULT_LAB_JOB_SHEET
        objectives = DEFAULT_LAB_OBJECTIVES
        opening = DEFAULT_LAB_OPENING
        if isinstance(body, dict):
            job_sheet = str(body.get("job_sheet") or job_sheet)
            objectives = str(body.get("objectives") or objectives)
            opening = str(body.get("opening_line") or opening)
        return (
            build_recruitai_v1_system_instruction(
                job_sheet=job_sheet,
                objectives=objectives,
                opening_line=opening,
            ),
            RECRUITAI_V1_OPENING_DEVELOPER,
        )
    return REFERENCE_SYSTEM_INSTRUCTION, REFERENCE_OPENING_DEVELOPER


def build_stt(stt_provider: str, openai_api_key: str):
    """STT: Deepgram (official quickstart) or OpenAI Realtime."""
    if stt_provider == "deepgram":
        deepgram_key = os.getenv("DEEPGRAM_API_KEY")
        if not deepgram_key:
            raise RuntimeError("DEEPGRAM_API_KEY required for Deepgram STT")
        return DeepgramSTTService(api_key=deepgram_key)

    return OpenAIRealtimeSTTService(
        api_key=openai_api_key,
        settings=OpenAIRealtimeSTTService.Settings(
            model=os.getenv("OPENAI_STT_MODEL") or "gpt-realtime-whisper",
            noise_reduction="near_field",
        ),
    )


def build_tts(openai_api_key: str, tts_provider: str, voice_id: str):
    """TTS: OpenAI Realtime or ElevenLabs."""
    if tts_provider == "elevenlabs":
        eleven_key = os.getenv("ELEVENLABS_API_KEY")
        if not eleven_key:
            raise RuntimeError("ELEVENLABS_API_KEY required for ElevenLabs TTS")
        return ElevenLabsTTSService(
            api_key=eleven_key,
            sample_rate=24000,
            settings=ElevenLabsTTSService.Settings(
                voice=voice_id or DEFAULT_ELEVENLABS_VOICE,
                model=os.getenv("ELEVENLABS_TTS_MODEL") or "eleven_flash_v2_5",
                language=Language.FR,
            ),
        )

    return OpenAIRealtimeTTSService(
        api_key=openai_api_key,
        settings=OpenAIRealtimeTTSService.Settings(
            voice=voice_id or DEFAULT_OPENAI_TTS_VOICE,
        ),
    )


def patch_smallwebrtc_request_data_alias() -> None:
    """Accept camelCase ``requestData`` from @pipecat-ai/small-webrtc-transport.

    Pipecat's dataclass only documents ``from_dict`` for the alias; FastAPI's
    TypeAdapter ignores unknown camelCase keys, so Lab prefs never reached the bot.
    """
    from typing import Any as TypingAny

    from pydantic import BaseModel, ConfigDict, Field

    import pipecat.transports.smallwebrtc.request_handler as rh

    class SmallWebRTCRequest(BaseModel):
        model_config = ConfigDict(extra="ignore", populate_by_name=True)

        sdp: str
        type: str
        pc_id: str | None = None
        restart_pc: bool | None = None
        request_data: TypingAny | None = Field(default=None, alias="requestData")

    rh.SmallWebRTCRequest = SmallWebRTCRequest
    # Import runner after patching the handler module, then rebind its local name.
    import pipecat.runner.run as runner_run

    runner_run.SmallWebRTCRequest = SmallWebRTCRequest
    logger.info("Patched SmallWebRTCRequest to accept requestData alias")


async def run_bot(transport: BaseTransport, runner_args: RunnerArguments) -> None:
    body = coerce_request_body(runner_args.body)
    mode = resolve_mode(body)
    stt_provider = resolve_stt_provider(body)
    tts_provider, voice_id = resolve_tts_choice(body)
    system_instruction, opening_developer = system_instruction_for(mode, body)
    openai_api_key = os.getenv("OPENAI_API_KEY")
    if not openai_api_key:
        raise RuntimeError("OPENAI_API_KEY required")

    logger.info(
        "Starting bot mode={} stt={} tts={} voice={} body_keys={}",
        mode,
        stt_provider,
        tts_provider,
        voice_id,
        sorted(body.keys()) if isinstance(body, dict) else type(body).__name__,
    )

    stt = build_stt(stt_provider, openai_api_key)
    tts = build_tts(openai_api_key, tts_provider, voice_id)

    llm = OpenAIResponsesLLMService(
        api_key=openai_api_key,
        settings=OpenAIResponsesLLMService.Settings(
            model=os.getenv("OPENAI_MODEL") or DEFAULT_OPENAI_MODEL,
            system_instruction=system_instruction,
        ),
    )

    context = LLMContext()
    user_aggregator, assistant_aggregator = LLMContextAggregatorPair(
        context,
        user_params=LLMUserAggregatorParams(vad_analyzer=SileroVADAnalyzer()),
    )

    pipeline = Pipeline(
        [
            transport.input(),
            stt,
            user_aggregator,
            llm,
            tts,
            transport.output(),
            assistant_aggregator,
        ]
    )

    worker = PipelineWorker(
        pipeline,
        params=PipelineParams(
            enable_metrics=True,
            enable_usage_metrics=True,
        ),
        observers=[],
    )

    runner = WorkerRunner(handle_sigint=runner_args.handle_sigint)

    await runner.add_workers(worker)

    @worker.rtvi.event_handler("on_client_ready")
    async def on_client_ready(rtvi):
        context.add_message({"role": "developer", "content": opening_developer})
        await worker.queue_frames([LLMRunFrame()])

    @transport.event_handler("on_client_connected")
    async def on_client_connected(transport, client):
        logger.info("Client connected")

    @transport.event_handler("on_client_disconnected")
    async def on_client_disconnected(transport, client):
        logger.info("Client disconnected")
        await runner.cancel()

    await runner.run()


async def bot(runner_args: RunnerArguments):
    transport_params = {
        "daily": lambda: DailyParams(
            audio_in_enabled=True,
            audio_out_enabled=True,
        ),
        "webrtc": lambda: TransportParams(
            audio_in_enabled=True,
            audio_out_enabled=True,
        ),
    }

    transport = await create_transport(runner_args, transport_params)

    await run_bot(transport, runner_args)


if __name__ == "__main__":
    patch_smallwebrtc_request_data_alias()
    from pipecat.runner.run import main

    main()
