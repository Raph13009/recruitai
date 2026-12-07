# `interview_config/` — instructions d’entretien

Pack Markdown assemblé au démarrage du mode Lab **RecruitAI V1**.

## Modifier le comportement

1. Édite le bon fichier (tableau ci-dessous).  
2. `cd bot && uv run pytest tests/test_assemble.py -q`  
3. Relance `uv run bot.py`  
4. Reteste dans `/recruiter/lab` → **RecruitAI V1 · Fideliance**

| Fichier | Contenu |
| --- | --- |
| `guardrails.md` | Règles impératives (identité IA, pas d’invention, stop immédiat…) |
| `identity.md` | Qui parle (Audrey, Fideliance, rôle) |
| `personality.md` | Ton, transitions, anti-script |
| `interview_flow.md` | Déroulé souple |
| `objectives.md` | Infos à recueillir + relances |
| `job_context.md` | Faits vérifiés / inconnus de la fiche |
| `scenarios.md` | Mises en situation |
| `closing.md` | Fin d’entretien |
| `assemble.py` | Ordre d’assemblage + phrase d’ouverture |

**Ne mets pas** de nouvelles consignes métier dans `bot.py` ou en dur dans `prompts.py` : le builder V1 appelle déjà cet assembleur.

Voir [`../README.md`](../README.md) et [`../../docs/INTERVIEW_ENGINE_V2.md`](../../docs/INTERVIEW_ENGINE_V2.md).
