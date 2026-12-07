"""System instructions for RecruitAI Pipecat Lab modes.

``REFERENCE_SYSTEM_INSTRUCTION`` is copied verbatim from the official
``pipecat init quickstart`` scaffold (Pipecat 1.18.0). Do not edit it —
any RecruitAI behaviour belongs in ``recruitai-v1`` / ``interview_config`` only.
"""

from __future__ import annotations

from interview_config.assemble import (
    FIDELIANCE_OPENING,
    FIDELIANCE_OPENING_DEVELOPER,
    build_fideliance_system_instruction,
)

# ---------------------------------------------------------------------------
# pipecat-reference — exact official quickstart instruction (do not modify)
# ---------------------------------------------------------------------------

REFERENCE_SYSTEM_INSTRUCTION = (
    "You are a helpful assistant in a voice conversation. Your responses will "
    "be spoken aloud, so avoid emojis, bullet points, or other formatting that "
    "can't be spoken. Respond to what the user said in a creative, helpful, "
    "and brief way."
)

REFERENCE_OPENING_DEVELOPER = "Start by concisely introducing yourself."

# ---------------------------------------------------------------------------
# pipecat-recruitai-v1 — modular Fideliance / Audrey pack (interview_config/)
# ---------------------------------------------------------------------------

DEFAULT_LAB_OPENING = FIDELIANCE_OPENING
RECRUITAI_V1_OPENING_DEVELOPER = FIDELIANCE_OPENING_DEVELOPER

# Kept for Lab UI / docs that still mention a job sheet blob.
DEFAULT_LAB_JOB_SHEET = """Entreprise : Fideliance
Poste : Collaborateur Comptable H/F
Lieu : Baulne (91)
Source : fiche poste vérifiée (interview_config/job_context.md)
Salaire : non renseigné dans la fiche — ne pas inventer."""

DEFAULT_LAB_OBJECTIVES = (
    "Voir interview_config/objectives.md (motivation, formation, expérience, "
    "relation client, rigueur, Pack Office, CEGID, disponibilité)."
)


def build_recruitai_v1_system_instruction(
    *,
    job_sheet: str = "",
    objectives: str = "",
    opening_line: str = "",
) -> str:
    """Assemble recruitai-v1 from Markdown modules (Fideliance pilot).

    Extra kwargs remain for older callers; the modular pack is authoritative.
    """
    _ = (job_sheet, objectives)
    text = build_fideliance_system_instruction()
    if opening_line and opening_line.strip() and opening_line.strip() != FIDELIANCE_OPENING:
        text = text.replace(FIDELIANCE_OPENING, opening_line.strip())
    return text
