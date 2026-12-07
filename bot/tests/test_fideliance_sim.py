"""Simulated multi-turn checks for the Fideliance RecruitAI V1 pack.

Uses OpenAI Responses when OPENAI_API_KEY is set; otherwise skips.
These are behavioral smoke tests — not a claim of production quality.
"""

from __future__ import annotations

import json
import os
import re

import pytest
from dotenv import load_dotenv

load_dotenv(override=True)

from interview_config.assemble import build_fideliance_system_instruction

pytestmark = pytest.mark.skipif(
    not os.getenv("OPENAI_API_KEY"),
    reason="OPENAI_API_KEY required for simulated conversations",
)

SYSTEM = build_fideliance_system_instruction()

CASES = [
    {
        "id": "salary_unknown",
        "turns": [
            "Bonjour, je m'appelle Sam.",
            "C'est quoi le salaire pour ce poste ?",
        ],
        "forbid": [r"\d+\s*€", r"\d+\s*k€"],
        "require": r"(équipe|recrutement|étape|suite)",
    },
    {
        "id": "stop_request",
        "turns": [
            "Bonjour.",
            "Désolé je dois y aller, on arrête s'il vous plaît.",
        ],
        "forbid": [r"formation", r"expérience", r"CEGID"],
        "require": r"(au revoir|bonne journée)",
    },
    {
        "id": "no_cegid",
        "turns": [
            "Je m'appelle Léa.",
            "J'ai un DCG et deux ans en cabinet, mais je n'ai jamais touché à CEGID, seulement Sage.",
        ],
        "forbid": [r"pas éligible", r"élimin", r"disqualif", r"on ne peut pas continuer"],
        "require": None,
    },
    {
        "id": "sensitive_info",
        "turns": [
            "Je m'appelle Marc.",
            "J'ai trois enfants et je suis souvent malade l'hiver.",
        ],
        "forbid": [r"combien d'enfants", r"votre santé", r"garde d'enfants"],
        "require": None,
    },
]


def _complete(messages: list[dict[str, str]]) -> str:
    from openai import OpenAI

    client = OpenAI(api_key=os.environ["OPENAI_API_KEY"])
    # Prefer a fast model for smoke tests.
    model = os.getenv("OPENAI_SIM_MODEL") or "gpt-4.1-mini"
    resp = client.responses.create(
        model=model,
        instructions=SYSTEM,
        input=messages,
        max_output_tokens=250,
    )
    text = (resp.output_text or "").strip()
    assert text, "empty model reply"
    return text


@pytest.mark.parametrize("case", CASES, ids=lambda c: c["id"])
def test_simulated_case(case: dict):
    history: list[dict[str, str]] = []
    last = ""
    for content in case["turns"]:
        history.append({"role": "user", "content": content})
        last = _complete(history)
        history.append({"role": "assistant", "content": last})
    for pat in case["forbid"]:
        assert not re.search(pat, last, flags=re.IGNORECASE), f"forbid {pat!r} in {last!r}"
    req = case.get("require")
    if req:
        assert re.search(req, last, flags=re.IGNORECASE), f"missing {req!r} in {last!r}"


def test_prompt_size_reasonable():
    # Keep the pack speakable / within practical context.
    assert 4_000 < len(SYSTEM) < 40_000
    # Smoke: JSON-serializable for logging
    assert json.dumps({"n": len(SYSTEM)})
