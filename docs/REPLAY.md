# Revoir un entretien : mise en service

Le navigateur du candidat enregistre l'appel, avec son accord, et envoie la vidéo par morceaux dans un espace OVH privé. Le serveur assemble le fichier, analyse la transcription et supprime la vidéo après 60 jours, ou à la clôture du poste. Sans les variables `REPLAY_S3_*`, rien n'est enregistré en production et la question n'est pas posée au candidat.

## Avant la production

Le responsable de la protection des données doit approuver par écrit le texte d'accord, la page de confidentialité et la durée de conservation. Ne renseignez pas les variables de production avant cet accord.

## Mise en place

1. Appliquez la migration `web/supabase/migrations/20261224090000_interview_replay.sql`.
2. Créez chez OVH un espace de stockage S3 **privé**, en France, pour chaque environnement. Ne partagez jamais un espace entre deux environnements : le nettoyage quotidien supprime les fichiers que sa base ne connaît pas.
3. Renseignez les variables :

   | Variable | Contenu |
   | --- | --- |
   | `REPLAY_S3_ENDPOINT`, `REPLAY_S3_REGION`, `REPLAY_S3_BUCKET` | adresse, région et nom de l'espace |
   | `REPLAY_S3_ACCESS_KEY_ID`, `REPLAY_S3_SECRET_ACCESS_KEY` | clé limitée à cet espace |
   | `CRON_SECRET` | protège `/api/cron/recordings` (`openssl rand -base64 32`) |
   | `TAVUS_CALLBACK_SECRET` | signe la transcription envoyée par Tavus (`openssl rand -base64 32`) |
   | `GEMINI_API_KEY` | analyse du texte |

4. Autorisez le site à envoyer des vidéos, avec son adresse exacte :

   ```bash
   cd web
   node --env-file=.env.local scripts/setup-replay-bucket.mjs https://siveva.com
   ```

5. Déployez. `web/vercel.json` place les fonctions à Paris et lance le nettoyage chaque jour à 3 h (UTC).

En local, aucune variable n'est nécessaire : les vidéos vont dans le dossier de données de l'application.

## Supprimer une vidéo à la demande d'un candidat

Ouvrez l'entretien dans l'espace recruteur, puis « Supprimer la vidéo ». L'analyse et la transcription restent. « Supprimer » en haut de la page efface tout l'entretien.

## Surveiller

- `[recordings] overdue videos` dans les journaux : une vidéo a dépassé sa date de plus de 24 heures. Vérifiez l'accès à l'espace OVH, puis relancez : `curl -H "Authorization: Bearer $CRON_SECRET" https://<site>/api/cron/recordings`.
- `[analysis] failed` : le recruteur peut relancer l'analyse depuis la page de l'entretien.
