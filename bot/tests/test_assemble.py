"""Unit tests for modular interview prompt assembly."""

from __future__ import annotations

from prompts import REFERENCE_SYSTEM_INSTRUCTION, build_recruitai_v1_system_instruction
from interview_config.assemble import (
    FIDELIANCE_OPENING,
    SECTION_FILES,
    assemble_system_instruction,
    build_fideliance_system_instruction,
)


def test_reference_instruction_unchanged():
    assert "helpful assistant in a voice conversation" in REFERENCE_SYSTEM_INSTRUCTION
    assert "Fideliance" not in REFERENCE_SYSTEM_INSTRUCTION
    assert "Audrey" not in REFERENCE_SYSTEM_INSTRUCTION


def test_section_order_priorities():
    priorities = [p for p, _, _ in SECTION_FILES]
    assert priorities == sorted(priorities)
    assert [k for _, k, _ in SECTION_FILES] == [
        "guardrails",
        "identity",
        "personality",
        "interview_flow",
        "objectives",
        "job_context",
        "scenarios",
        "closing",
    ]


def test_assemble_includes_required_content():
    packed = assemble_system_instruction()
    text = packed.text
    assert packed.scenario_id == "fideliance_collaborateur_comptable"
    assert "GR-01" in text
    assert "Audrey" in text
    assert "Fideliance" in text
    assert "Baulne" in text
    assert "CEGID" in text
    assert "SC-01" in text or "relations_clients" in text
    # No Tavus-only mechanics in the assembled pack (end_call rewritten for Pipecat)
    assert "Phoenix" not in text
    assert "end_call" not in text
    assert "cesse immédiatement de parler" in text or "fin de session" in text
    assert "<emotion" not in text


def test_build_fideliance_has_opening():
    text = build_fideliance_system_instruction()
    assert FIDELIANCE_OPENING in text
    assert "intelligence artificielle" in text.lower() or "IA" in text


def test_recruitai_v1_builder_uses_pack():
    text = build_recruitai_v1_system_instruction()
    assert "guardrails" in text.lower() or "GR-09" in text
    assert "Collaborateur Comptable" in text or "collaborateur comptable" in text
