# Plan SEO — Siveva

Généré le 2026-12-04 par `keyword_plan.py`. Une page = une recherche d'acheteur.
15 pages, dont 0 pages de ville. Hub des services : `/services/` (à lier dans le pied de page). Portée : nationale, mots-clés sans ville.
Site existant : 8 pages relevées le 2026-12-04 (seo/routes.txt).

## Points d'attention

- Volumes de recherche non renseignés : priorités fixées par le métier. Pour les chiffrer gratuitement, voir seo/MOTS-CLES-A-CHIFFRER.md (Keyword Planner et Google Trends).
- Portée nationale : mots-clés sans ville, plus disputés qu'une recherche locale. Vérifier qu'ils existent (suggest.py) et préférer les formes précises : prestation nommée, « pour [public] », comparaison.
- 3 page(s) du plan existent déjà sur le site : adresse conservée, statut « à reprendre » (réécrire en place, ne pas créer une seconde page).

## Vague 1 — à la création du site

| # | Page | Mot-clé visé | Adresse | Title | Volume | Statut |
|---|---|---|---|---|---|---|
| 1 | Entretien IA en recrutement | entretien ia recrutement | `/` | Entretien IA en recrutement · compte rendu factuel, sans score · Siveva | — | à reprendre (déjà en ligne) |
| 2 | Nos services | — | `/services/` | Nos services · Entretien IA en visio · Siveva | — | à écrire |
| 3 | Entretien vidéo IA pour le recrutement | entretien vidéo ia recrutement | `/services/entretien-video-ia-recrutement` | Entretien vidéo IA pour le recrutement · compte rendu factuel, sans score · Siveva | — | à écrire |
| 4 | Préqualification de candidats pour l'intérim | préqualification candidats intérim | `/services/prequalification-candidats-interim` | Préqualification de candidats pour l'intérim · dès le lien reçu · Siveva | — | à écrire |
| 5 | Entretien automatisé de recrutement | entretien automatisé recrutement | `/services/entretien-automatise-recrutement` | Entretien automatisé de recrutement · compte rendu factuel, sans score · Siveva | — | à écrire |
| 6 | Logiciel d'entretien IA | logiciel entretien ia | `/services/logiciel-entretien-ia` | Logiciel d'entretien IA · Compte rendu factuel, sans score · Siveva | — | publiée |
| 7 | À propos | — | `/a-propos` | À propos · Siveva | — | à écrire |
| 8 | Contact | — | `/contact` | Contact & devis · Siveva | — | à reprendre (déjà en ligne) |
| 9 | Mentions légales | — | `/mentions-legales` | Mentions légales · Siveva | — | à écrire |
| 10 | Politique de confidentialité | — | `/confidentialite` | Politique de confidentialité · Siveva | — | à reprendre (déjà en ligne) |

Notes :

- `/services/` — liste toutes les pages de service ; lié dans le pied de page de tout le site

## Vague 3 — publics, comparaisons, avis

| # | Page | Mot-clé visé | Adresse | Title | Volume | Statut |
|---|---|---|---|---|---|---|
| 11 | Entretien IA en visio pour les agences d'intérim | entretien ia en visio agences d'intérim | `/services/entretien-ia-visio-agences-interim` | Entretien IA en visio pour les agences d'intérim · … · Siveva | — | à écrire |
| 12 | Préqualification candidats intérim pour la logistique | préqualification candidats intérim logistique | `/services/prequalification-candidats-interim-logistique` | Préqualification candidats intérim pour la logistique · … · Siveva | — | à écrire |
| 13 | Entretien IA ou recruteur | entretien ia ou recruteur | `/entretien-ia-ou-recruteur` | Entretien IA ou recruteur · … · Siveva | — | à écrire |
| 14 | Chatbot recrutement ou entretien vidéo | chatbot recrutement ou entretien vidéo | `/chatbot-recrutement-ou-entretien-video` | Chatbot recrutement ou entretien vidéo · … · Siveva | — | à écrire |
| 15 | Avis sur Siveva | siveva avis | `/avis` | Avis sur Siveva · … · Siveva | — | écartée |

Notes :

- `/entretien-ia-ou-recruteur` — comparaison de catégories : n'écrire qu'avec des faits vérifiables
- `/chatbot-recrutement-ou-entretien-video` — comparaison de catégories : n'écrire qu'avec des faits vérifiables
- `/avis` — page d'avis : tous les avis, ou les plus récents dans l'ordre chronologique, sans sélection, chacun avec sa source et sa date ; dire s'ils sont contrôlés et comment (art. L111-7-2) ; lien vers la plateforme
- `/avis` — aucun avis dans la fiche : page à écrire quand le client en aura

## Le site existant

Une adresse déjà en ligne ne change pas sans raison : Google la connaît, d'autres sites y renvoient peut-être.

### Pages du plan déjà en ligne

| Page du plan | Adresse en ligne | Pourquoi | Clics | Adresse prévue |
|---|---|---|---|---|
| Entretien IA en recrutement | `/` | adresse indiquée dans la fiche client | 0 | — |
| Contact | `/contact` | adresse indiquée dans la fiche client | 0 | — |
| Politique de confidentialité | `/confidentialite` | adresse indiquée dans la fiche client | 0 | — |

### Déjà en ligne, hors du plan

Rien à supprimer : ces pages restent en ligne.

| Adresse | Title | Clics | Note |
|---|---|---|---|
| `/demo` | — | 0 | hors des recherches d'acheteurs du plan : la garder si elle sert aux visiteurs |
| `/forgot-password` | — | 0 | hors des recherches d'acheteurs du plan : la garder si elle sert aux visiteurs |
| `/login` | — | 0 | hors des recherches d'acheteurs du plan : la garder si elle sert aux visiteurs |
| `/reset-password` | — | 0 | hors des recherches d'acheteurs du plan : la garder si elle sert aux visiteurs |
| `/signup` | — | 0 | hors des recherches d'acheteurs du plan : la garder si elle sert aux visiteurs |

## Maillage

Chaque page renvoie vers le hub et vers les pages listées dans `liens_vers` de `plan.json`. Les liens se placent dans un paragraphe, avec une ancre qui décrit la page visée.

## À faire avant d'écrire

1. Relire chaque ligne : cette recherche existe-t-elle, le client rend-il cette prestation ? (`suggest.py` pour vérifier)
2. Compléter le bénéfice de chaque title (remplacer « … ») avec un fait de la fiche client.
3. Passer au statut `ecartee` les pages retirées, avec la raison dans `notes`.
4. Écrire les pages dans l'ordre de la colonne #, une à la fois (mode `page`). Une page « à reprendre » existe déjà : on réécrit son texte en place, à la même adresse.
