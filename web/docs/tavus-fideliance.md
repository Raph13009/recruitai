# Tavus expérimental — Fideliance

Comparaison avatar / voix pour RecruitAI. **LiveAvatar reste le défaut.** Production inchangée tant que `TAVUS_ALLOW_PRODUCTION` n’est pas activé.

## 1. Méthodes Tavus compatibles

| Mode | Compatible ? | Comment |
|---|---|---|
| **Full Pipeline** | Oui | PAL `pipeline_mode: full` + Daily (`@daily-co/daily-js`) dans notre CallRoom. |
| **Echo (audio base64)** | Oui (pont mince) | OpenAI Realtime → PCM24k → `conversation.echo`. Pas de double micro (Echo mic disabled). |
| **LiveKit / Pipecat / Agora** | Possible mais disproportionné | Nécessiterait un worker LiveKit/Pipecat. Reporté. |
| **OpenAI Realtime natif dans Tavus** | Non direct | Docs Speech-to-Speech = GPT Live via Pipecat/LiveKit, pas notre WS PCM existant. |

## 2. Modes opérationnels (lab owner)

UI : **`/recruiter/lab`** (sidebar Lab, owners) — pas Settings.  
Picker voix (OpenAI / Gemini / Tavus) + avatar (LiveAvatar / Tavus / audio seul) → bouton **Démarrer un entretien test**.  
Cookie `recruitai_lab` (7 jours) appliqué sur le lien créé.

Stacks dérivées :

1. `openai_liveavatar` — OpenAI Realtime + LiveAvatar  
2. `gemini_liveavatar` — Gemini Live + LiveAvatar  
3. `tavus_full` — Tavus STT+LLM+TTS+Face  
4. `openai_tavus_echo` — OpenAI Realtime + Face Tavus Echo

## 3. Faces testables (compte réel)

Préférées (disponibles sur la clé actuelle) :

- Joyce `r4b03c679d42`
- Audrey `r8fbdfb197a8`
- Brooke `rc8992fe8e8e`
- Lee `r8495a788aa1`
- Emily `r12de861fc9f`

Liste complète via `GET /api/recruiter/tavus/faces`.

## 4. Voix française

- Full Pipeline : `languages: ["fr"]` + TTS `tavus-auto` (voix liée à la Face / stock).  
- À A/B : Faces Joyce / Audrey / Brooke avec français forcé.  
- OpenAI Realtime (Echo) : voix OpenAI (`coral` / `shimmer` / …) — accent US possible ; le Full Pipeline Tavus est en général meilleur en FR.

## 5. Latences

Mesures live (1ʳᵉ parole, médiane, P95) **non inventées** : à remplir après un join réel autorisé.

Probe `test_mode` (0 €) mesure seulement la création API :

```bash
# depuis l’UI Lab → « Probe Full (0 €) »
```

Champs à noter lors d’un essai payant court :

- `init_ms` (token / conversation)
- temps jusqu’à première parole
- latence tour candidat → IA (médiane / P95)
- sync lèvres (qualitatif)
- stabilité 5–10 min

## 6. Coûts estimés (fourchette docs, pas un devis)

| Durée | Estimation basse | Estimation haute |
|---|---|---|
| 5 min | ~$1.00 | ~$2.25 |
| 10 min | ~$2.00 | ~$4.50 |

Utiliser d’abord les crédits / minutes gratuits. Les probes `test_mode=true` ne consomment pas de minutes. **Aucun join facturé sans ton accord.**

## 7. Prompt

`buildSystemInstruction` / `buildTavusPalSystemPrompt` structurés :

Identity · Personality · Behavioral Rules · Objectives · Context · Closing · Safeguards  

Sans Slide Presenter. Perception / émotion désactivées côté PAL.

## 8. Blocages & clés

| Besoin | Variable |
|---|---|
| API Tavus | `TAVUS_API_KEY` (déjà en local) |
| Activer lab | `TAVUS_EXPERIMENTAL=true` (défaut local si clé présente) |
| Prod (désactivé) | `TAVUS_ALLOW_PRODUCTION=false` |
| PALs persistés | `.data/tavus-pals.json` ou `TAVUS_FULL_PAL_ID` / `TAVUS_ECHO_PAL_ID` |

### Limites connues

- Tool-calling Tavus → mémoire RecruitAI : branché via app-messages ; à valider sur un vrai call.  
- Echo : latence lip-sync + qualité dépendent du batching PCM ; pas aussi natif que LiveAvatar `agent.speak`.  
- Compte Free/Starter : faces stock verrouillées selon plan — l’API ne renvoie que les faces utilisables.

## Sécurité

- Clé serveur uniquement (`x-api-key`).  
- Pas d’enregistrement (`enable_recording: false`).  
- Pas de Raven / émotion.  
- Cap 10 min / conversation d’essai.
