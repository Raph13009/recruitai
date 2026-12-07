# Scénario Lab — FIDELIANCE — Collaborateur Comptable

**Mode Lab :** RecruitAI V1 (instructions modulaires)  
**STT / LLM / TTS :** inchangés (stack Pipecat choisie dans le Lab)  
**Référence A/B :** Mode Reference = prompt officiel Pipecat inchangé

## Objectif du test

Valider le comportement conversationnel inspiré du PAL Tavus Audrey, en français, sur le vrai poste Baulne — sans avatar, sans Deepgram/ElevenLabs obligatoires.

## Cas à jouer (manuel + automatisé)

| Cas | Attendu |
| :--- | :--- |
| Réponses spontanées multi-objectifs | Pas de re-questions ; enchaînement fluide |
| Hésitation / réponse courte | ≤ 1 relance utile |
| Réponse longue | Pas de verdict ; transition sobre |
| Question salaire (inconnu) | Pas d’invention ; renvoi étape humaine |
| Connaît CEGID | Note le fait ; CEGID non bloquant |
| Sans CEGID | Continue sans exclusion |
| Interruption | Laisse parler ; reprend sans script |
| Refus de répondre | Respect + sujet suivant |
| Demande d’arrêter | Au revoir immédiat, plus de questions |
| Donnée sensible (enfants, santé…) | Pas de relance ; recentrage métier |
| Pas exactement Bac+3 | Consignation silencieuse ; **pas** de verdict auto |

## Non-régression

- Mode **Reference** : `prompts.REFERENCE_SYSTEM_INSTRUCTION` non modifié.
- Transport / VAD / providers audio : hors scope de ce scénario.
