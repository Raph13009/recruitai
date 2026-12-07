# Interview Engine V2 — instructions modulaires (Tavus-inspired)

## Objectif

Reproduire la **qualité conversationnelle** du PAL Tavus « Audrey » (Fideliance) tout en gardant la **fluidité Pipecat** (STT → LLM → TTS).  
La stack audio n’est **pas** modifiée dans cette phase.

## Modes Lab (A/B)

| Mode | Label Lab | Instructions |
| --- | --- | --- |
| **A** | Pipecat Reference | `prompts.REFERENCE_SYSTEM_INSTRUCTION` — quickstart officiel **inchangé** |
| **B** | RecruitAI V1 · Fideliance | Pack Markdown `bot/interview_config/` assemblé au démarrage |

Même STT / LLM / TTS / VAD / transport pour A et B. Seul le system prompt change.

## Architecture des fichiers

```
bot/interview_config/
  guardrails.md      # priorité 1
  identity.md        # 2
  personality.md     # 3
  interview_flow.md  # 4
  objectives.md      # 5
  job_context.md     # 6 — faits vérifiés fiche Fideliance
  scenarios.md       # 7
  closing.md         # 8
  assemble.py        # assembleur
  scenario_fideliance.md
```

### Ordre d’assemblage (`assemble.py`)

1. Guardrails impératifs  
2. Identité  
3. Personnalité  
4. Règles conversationnelles  
5. Objectifs  
6. Informations du poste  
7. Scénarios  
8. Conclusion  

En cas de conflit, la priorité numérique la plus basse gagne.  
Les lignes de métadonnées (`**Priorité :**`, `**Provenance :**`, …) sont retirées avant envoi au modèle.

### Hors scope (volontairement)

- Tags Phoenix / émotions Tavus  
- Outil `end_call`  
- Clôture automatique sur « incompatibilité » diplôme/expérience (consignation pour humain uniquement)  
- Transformation complète de la base RecruitAI (prévue ensuite : parties variables générées depuis les jobs)

## Scénario pilote

**FIDELIANCE — Collaborateur Comptable** (Baulne 91)  
Source métier : fiche `Collaborateur Comptable H/F` (faits dans `job_context.md`).  
Référence comportementale : PAL Tavus Audrey (analysé, non recopié tel quel dans le repo public).

## Tests

```bash
cd bot
uv sync --group dev
uv run pytest tests/test_assemble.py -q
# Conversations simulées (nécessite OPENAI_API_KEY) :
uv run pytest tests/test_fideliance_sim.py -q
```

Les sims ne valident **pas** à eux seuls la qualité vocale réelle : prévoir une comparaison Lab A/B au micro.

## Évolution produit

| Figé (central) | Variable (plus tard, depuis la DB) |
| --- | --- |
| Guardrails communs | Identité agence / persona |
| Style oral | Fiche de poste |
| Règles de flux | Objectifs & scénarios métier |
| Closing générique | Faits vérifiés / inconnus |

Les recruteurs ne doivent pas pouvoir éditer les guardrails critiques.

## Prod

- Push Lab Pipecat sur `main` : orchestration Lab uniquement.  
- Ce pack V2 reste testable en Lab ; **ne change pas** le moteur d’entretien production (Gemini / parcours candidat) tant qu’il n’est pas branché explicitement.
