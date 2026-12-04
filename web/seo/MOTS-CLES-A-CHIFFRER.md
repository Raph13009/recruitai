# Mots-clés à chiffrer — Siveva

Deux outils gratuits de Google, sans abonnement. Aucun n'a d'API ouverte : la dernière étape est manuelle et prend quelques minutes.

## 1. Keyword Planner : volumes de recherche

1. Ouvrir Google Ads (compte sans campagne) > Outils > Planificateur de mots clés > « Obtenir le volume de recherche et les prévisions ».
2. Coller le contenu de `keyword-planner.txt` (9 expressions). Choisir la zone : la France, ou la région du client pour un métier local.
3. Démarrer, puis télécharger le résultat en CSV.
4. Le donner au plan : `python3 ~/.claude/skills/seo-playbook/scripts/keyword_plan.py --fiche seo/fiche-client.json --out seo/ --volumes "<export>.csv"`.

Sans dépense publicitaire, Google répond par fourchettes (« 100 – 1 k ») : un ordre de grandeur pour départager deux pages, pas un chiffre à montrer au client. Une recherche à 0 ou sans chiffre n'est pas inexistante : ne retirer aucune page pour cette seule raison.

**Sans la ville** (le volume se lit ici ; la zone du Planner fait la géographie) :

- entretien ia recrutement
- entretien vidéo ia recrutement
- préqualification candidats intérim
- entretien automatisé recrutement
- logiciel entretien ia
- entretien ia en visio agences d'intérim
- préqualification candidats intérim logistique
- entretien ia ou recruteur
- chatbot recrutement ou entretien vidéo

## 2. Google Trends : lequel est le plus cherché ?

Zone : FR. Chaque lien ouvre une comparaison sur cinq ans. Trends ne donne pas de volumes mais un indice relatif (100 = le plus cherché du graphique) : il tranche entre deux pages, et la courbe montre la saison (pic, creux) à noter dans le plan.

- **Quel service est le plus recherché ?** — entretien ia recrutement, entretien vidéo ia recrutement, préqualification candidats intérim, entretien automatisé recrutement, logiciel entretien ia — [ouvrir](https://trends.google.com/trends/explore?date=today%205-y&geo=FR&hl=fr&q=entretien%20ia%20recrutement,entretien%20vid%C3%A9o%20ia%20recrutement,pr%C3%A9qualification%20candidats%20int%C3%A9rim,entretien%20automatis%C3%A9%20recrutement,logiciel%20entretien%20ia)
- **Quel nom du métier les gens tapent-ils ?** — entretien ia recrutement, entretien ia, entretien vidéo ia, préqualification candidats, recrutement intérim — [ouvrir](https://trends.google.com/trends/explore?date=today%205-y&geo=FR&hl=fr&q=entretien%20ia%20recrutement,entretien%20ia,entretien%20vid%C3%A9o%20ia,pr%C3%A9qualification%20candidats,recrutement%20int%C3%A9rim)
- **Quel public cherche le plus ?** — entretien ia en visio agences d'intérim, préqualification candidats intérim logistique — [ouvrir](https://trends.google.com/trends/explore?date=today%205-y&geo=FR&hl=fr&q=entretien%20ia%20en%20visio%20agences%20d%27int%C3%A9rim,pr%C3%A9qualification%20candidats%20int%C3%A9rim%20logistique)

Un terme sans courbe (« pas assez de données ») veut dire peu de recherches, pas aucune : le garder si c'est la recherche d'un vrai client. Pour viser une région, relancer avec `--geo FR-XXX` (`FR-ARA`, `FR-IDF`, `FR-PAC`, `FR-OCC`, `FR-NAQ`…). Les liens n'ont pas été ouverts depuis ce script : vérifier au premier usage.
