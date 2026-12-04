# SEO Siveva (playbook)

État SEO du site public **Siveva** (`https://siveva.com`), produit avec le skill `seo-playbook`.

## Où est quoi

| Chemin | Rôle |
|---|---|
| `fiche-client.json` | Faits vérifiés uniquement (source de toute rédaction) |
| `plan.json` / `PLAN-SEO.md` | Carte des pages (une recherche d’acheteur = une page) |
| `routes.txt` | Routes du code (site existant) |
| `pages/*.md` | Pages rédigées (aucune pour l’instant) |
| `A-CONFIRMER.md` | Faits à récupérer avant de publier |
| `SUGGESTIONS.md` | Suggestions Google du 2026-12-04 |

Skill installé : `.cursor/skills/seo-playbook/` (projet) et `~/.claude/skills/seo-playbook/` (scripts).

## Commandes utiles

```bash
cd web

# Régénérer le plan
python3 ~/.claude/skills/seo-playbook/scripts/keyword_plan.py \
  --fiche seo/fiche-client.json --out seo/ --existant seo/routes.txt

# Vérifier les suggestions Google
python3 ~/.claude/skills/seo-playbook/scripts/suggest.py --dir seo

# Écrire une page (après le plan) : mode page du skill, puis
python3 ~/.claude/skills/seo-playbook/scripts/page_lint.py \
  --file seo/pages/<slug>.md --fiche seo/fiche-client.json --plan seo/plan.json --siblings seo/pages

# Contrôle avant ouverture
python3 ~/.claude/skills/seo-playbook/scripts/launch_check.py https://siveva.com \
  --fiche seo/fiche-client.json --routes seo/routes.txt --out seo/rapports/lancement
```

## Adaptations Siveva

- Marque publique **Siveva** (le dépôt s’appelle encore recruitai).
- Portée **nationale** (SaaS), hub `/services/`, CTA `/contact?devis`.
- Kit Next.js branché : `src/lib/seo-playbook.ts`, catch-all `[...chemin]`, hub `/services`, `sitemap.ts`, `robots.ts`, JSON-LD Organization.
- Pas de page `/avis` tant qu’il n’y a aucun avis dans la fiche (statut `ecartee`).
- Mentions légales et à-propos : encore à créer (plan vague 1).

## Publié dans cette passe (2026-12-04)

- `/` reprise SEO (H1 + title + FAQ claire + maillage)
- `/services/logiciel-entretien-ia`
- `/services/entretien-video-ia-recrutement`
- `/mentions-legales` (minimal)
- IndexNow clé + ping tenté

Pages gelées jusqu’au **2027-02-12**. Prochaine vague : préqualification intérim, puis publics / comparaisons — après faits manquants dans `A-CONFIRMER.md`.
