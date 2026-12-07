# RecruitAI · bot Pipecat

Moteur vocal Lab isolé. Orchestration **Pipecat 1.18**, instructions d’entretien en **Markdown modulaires** (inspirées du PAL Tavus Audrey / Fideliance).

> **Règle d’or :** ne hardcode pas le comportement d’entretien dans `bot.py`.  
> Tu modifies les fichiers de `interview_config/`, tu laisses l’assembleur reconstruire le prompt.

Docs détaillées :

- [`docs/PIPECAT_BASELINE.md`](../docs/PIPECAT_BASELINE.md) — baseline technique (pipeline, modes, non-régression)
- [`docs/INTERVIEW_ENGINE_V2.md`](../docs/INTERVIEW_ENGINE_V2.md) — moteur d’instructions V2

---

## 1. Architecture en deux couches

```
┌─────────────────────────────────────────────────────────────┐
│  RecruitAI Lab  (/recruiter/lab)                             │
│  Mode A = Reference · Mode B = RecruitAI V1 · Fideliance     │
│  Choix STT / TTS · envoie request_data au bot                │
└───────────────────────────┬─────────────────────────────────┘
                            │ SmallWebRTC  POST /api/offer
                            ▼
┌─────────────────────────────────────────────────────────────┐
│  bot/  (ce dossier)                                          │
│                                                              │
│  PIPECAT (inchangé pour l’instant)                           │
│    STT → LLM → TTS · Silero VAD · transport WebRTC           │
│                                                              │
│  INSTRUCTIONS (seule partie à éditer pour le fond)           │
│    interview_config/*.md  →  assemble.py  →  system prompt   │
└─────────────────────────────────────────────────────────────┘
```

| Couche | Rôle | Où ça vit |
| --- | --- | --- |
| **Pipecat** | Audio, tours de parole, providers | `bot.py` |
| **Interview config** | Identité, garde-fous, fiche, scénarios | `interview_config/` |
| **Lab UI** | A/B + démarrage session | `web/` → `/recruiter/lab` |

Le client générique `http://127.0.0.1:7860/client` sert à smoke-tester Pipecat.  
Le scénario **Fideliance / Audrey** se teste dans le **Lab** (`http://localhost:3000/recruiter/lab`).

---

## 2. Stack Pipecat (Lab actuelle)

| Layer | Options Lab | Notes |
| --- | --- | --- |
| Transport | SmallWebRTC | `POST /api/offer` |
| VAD | Silero | via aggregator Pipecat |
| STT | **OpenAI** Realtime ou **Deepgram** | choix Lab → `request_data.stt_provider` |
| LLM | OpenAI Responses (`gpt-4.1`) | fixe pour l’instant |
| TTS | **OpenAI** ou **ElevenLabs** | choix Lab → `tts_provider` + `voice_id` |

Clés dans `bot/.env` (jamais committer) : `OPENAI_API_KEY`, optionnel `DEEPGRAM_API_KEY`, `ELEVENLABS_API_KEY`.  
Côté web Lab : `PIPECAT_READY`, `PIPECAT_DEEPGRAM=true` si Deepgram est dispo.

### Modes

| `mode` | Lab | Instructions |
| --- | --- | --- |
| `reference` | Pipecat Reference | Prompt officiel quickstart — **ne pas modifier** (`prompts.REFERENCE_SYSTEM_INSTRUCTION`) |
| `recruitai-v1` | RecruitAI V1 · Fideliance | Pack `interview_config/` assemblé au démarrage |

Même pipeline audio pour les deux. Seul le system prompt change.

---

## 3. Interview config (Tavus-inspired)

Structure inspirée du PAL Tavus Audrey, **réécrite en français** pour Pipecat :

- pas de tags Phoenix / émotions Tavus  
- pas d’outil `end_call`  
- pas de verdict / clôture auto sur « incompatibilité » (relecture humaine)  
- transparence IA obligatoire à l’ouverture  

### Fichiers à éditer

```
interview_config/
  guardrails.md       # 1  règles impératives (GR-01 …)
  identity.md         # 2  qui parle (Audrey, Fideliance, IA)
  personality.md      # 3  ton, transitions, anti-script
  interview_flow.md   # 4  déroulé souple
  objectives.md       # 5  infos à recueillir
  job_context.md      # 6  faits vérifiés / inconnus (fiche poste)
  scenarios.md        # 7  mises en situation
  closing.md          # 8  fin d’entretien
  assemble.py         # assembleur (ordre + strip métadonnées)
  scenario_fideliance.md   # checklist de test Lab
```

### Ordre d’assemblage (priorité)

En cas de contradiction, **le numéro le plus bas gagne** :

1. Guardrails → 2. Identité → 3. Personnalité → 4. Flux → 5. Objectifs → 6. Poste → 7. Scénarios → 8. Closing  

L’assembleur retire les lignes de méta (`**Priorité :**`, `**Provenance :**`, …) avant envoi au LLM.

### Comment modifier un comportement

| Tu veux changer… | Tu édites… | Tu ne touches pas… |
| --- | --- | --- |
| Ton / formules à éviter | `personality.md` | `bot.py` |
| Une règle métier (ex. pas de salaire inventé) | `guardrails.md` + éventuellement `job_context.md` | hardcode dans `prompts.py` |
| Questions / objectifs de collecte | `objectives.md` | — |
| Faits Fideliance (missions, avantages, process) | `job_context.md` uniquement avec des faits **vérifiés** | inventer dans le prompt |
| Mises en situation | `scenarios.md` | — |
| Phrase d’ouverture | `assemble.py` (`FIDELIANCE_OPENING`) ou `identity.md` + opening block | Lab cookie |
| Pipeline audio / providers | `bot.py` + Lab | les `.md` |

Après une édition Markdown :

```bash
cd bot
uv run pytest tests/test_assemble.py -q
# optionnel, consomme OpenAI :
uv run pytest tests/test_fideliance_sim.py -q
# relancer le bot pour recharger le pack
uv run bot.py
```

Puis retester en Lab : mode **RecruitAI V1 · Fideliance**.

---

## 4. Lancer

```bash
# Terminal 1 — bot
cd bot
uv sync
cp .env.example .env   # remplir les clés
uv run bot.py
# → http://127.0.0.1:7860  (API + /client générique)

# Terminal 2 — web Lab
cd web
npm run dev
# → http://localhost:3000/recruiter/lab
```

1. Choisir **RecruitAI V1 · Fideliance** (ou Reference pour A/B).  
2. STT / voix TTS.  
3. **Démarrer** → `/recruiter/lab/run`.  

Le Lab envoie `mode`, `stt_provider`, `tts_provider`, `voice_id` dans `requestData` (camelCase ; le bot accepte l’alias).

---

## 5. Tests

```bash
cd bot
uv sync --group dev
uv run pytest tests/test_assemble.py -q      # structure + contenu pack
uv run pytest tests/test_fideliance_sim.py -q  # sims conversationnelles (OPENAI_API_KEY)
```

Les sims ne remplacent pas un essai vocal réel en Lab.

---

## 6. Évolution produit (cible)

| Figé (équipe produit) | Variable (plus tard, depuis la DB jobs) |
| --- | --- |
| Guardrails communs | Identité agence / persona |
| Style oral | Fiche de poste → `job_context` |
| Règles de flux / closing | Objectifs & scénarios métier |

Les recruteurs ne doivent pas éditer les guardrails critiques.  
Tant que ce n’est pas branché explicitement, **le parcours candidat production** (hors Lab) reste inchangé.
