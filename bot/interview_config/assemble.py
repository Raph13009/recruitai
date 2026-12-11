"""Assemble RecruitAI V1 system instructions from modular Markdown.

Priority order (documented in docs/INTERVIEW_ENGINE_V2.md):

1. guardrails.md
2. identity.md
3. personality.md
4. interview_flow.md
5. objectives.md
6. job_context.md
7. scenarios.md
8. closing.md

Only the recruitai-v1 mode uses this assembler. The Pipecat Reference
instruction must stay untouched in ``prompts.REFERENCE_SYSTEM_INSTRUCTION``.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

CONFIG_DIR = Path(__file__).resolve().parent

# Stable assembly order — do not reorder lightly.
SECTION_FILES: tuple[tuple[int, str, str], ...] = (
    (1, "guardrails", "guardrails.md"),
    (2, "identity", "identity.md"),
    (3, "personality", "personality.md"),
    (4, "interview_flow", "interview_flow.md"),
    (5, "objectives", "objectives.md"),
    (6, "job_context", "job_context.md"),
    (7, "scenarios", "scenarios.md"),
    (8, "closing", "closing.md"),
)

HEADER = """# RecruitAI V1 — instructions d'entretien (assemblage)

Tu conduis un entretien vocal. Tes réponses sont lues à voix haute : pas d'emojis, de listes à puces parlées, ni de formatage non oral.
Les sections ci-dessous sont ordonnées par priorité. En cas de tension entre deux règles, la section de priorité numérique la plus basse (1 = la plus haute) l'emporte.
N'invente pas de faits hors « job_context ». N'annonce jamais de score ni de décision d'embauche.
"""


@dataclass(frozen=True)
class AssembledPrompt:
    text: str
    sections: tuple[str, ...]
    scenario_id: str


def _read(name: str) -> str:
    path = CONFIG_DIR / name
    if not path.is_file():
        raise FileNotFoundError(f"Missing interview config section: {path}")
    return path.read_text(encoding="utf-8").strip()


def _strip_meta_headings(md: str) -> str:
    """Keep model-facing content; drop our internal priority/provenance lines.

    Pipecat has no Tavus ``end_call`` tool: rewrite those lines to a verbal stop
    so closing / guardrails still force an immediate hang-up behaviour.
    """
    lines: list[str] = []
    for line in md.splitlines():
        stripped = line.strip()
        if stripped.startswith("**Priorité :**"):
            continue
        if stripped.startswith("**Provenance :**"):
            continue
        if stripped.startswith("**Variable produit"):
            continue
        if stripped.startswith("**Source :**"):
            continue
        if stripped.startswith("**Note :**") and ("Phoenix" in stripped or "Tavus" in stripped):
            continue
        if "Phoenix" in stripped:
            continue
        if "end_call" in stripped:
            # Drop pure tool-invocation lines; keep oral close intent on mixed lines.
            lower = stripped.lower()
            if "appelle" in lower or "outil" in lower or stripped.startswith("Puis "):
                lines.append(
                    "- Après l'au revoir : cesse immédiatement de parler ; "
                    "le client coupe la session."
                )
                continue
            cleaned = (
                stripped.replace("`end_call`", "la fin de session")
                .replace("end_call", "la fin de session")
            )
            lines.append(cleaned)
            continue
        lines.append(line)
    return "\n".join(lines).strip()


def assemble_system_instruction(*, scenario_id: str = "fideliance_collaborateur_comptable") -> AssembledPrompt:
    """Build the full system instruction once at session start."""
    parts: list[str] = [HEADER]
    used: list[str] = []
    for priority, key, filename in SECTION_FILES:
        body = _strip_meta_headings(_read(filename))
        parts.append(f"\n\n---\n\n## [{priority}] {key}\n\n{body}")
        used.append(key)
    text = "".join(parts).strip() + "\n"
    return AssembledPrompt(text=text, sections=tuple(used), scenario_id=scenario_id)


FIDELIANCE_OPENING = (
    "Bonjour, je suis Audrey, une intelligence artificielle qui conduit un premier "
    "entretien de présélection pour Fideliance, pour le poste de collaborateur comptable "
    "à Baulne. Comment puis-je vous appeler ?"
)

FIDELIANCE_OPENING_DEVELOPER = (
    "Begin the interview now with the exact Fideliance opening line from your instructions "
    "(Audrey, IA, Fideliance, Collaborateur Comptable, Baulne, ask how to address the candidate). "
    "Then wait."
)


def fideliance_opening_block(opening_line: str = FIDELIANCE_OPENING) -> str:
    return (
        "\n\n---\n\n## [0] opening\n\n"
        f"Ouverture exacte, une seule fois, puis attends : « {opening_line} »\n"
        "Ne régénère jamais cette intro plus tard.\n"
    )


def build_fideliance_system_instruction() -> str:
    assembled = assemble_system_instruction()
    return assembled.text + fideliance_opening_block()
