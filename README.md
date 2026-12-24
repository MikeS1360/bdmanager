# BDMan sur le téléphone

Appli web installable (Android), **en consultation seule**. Elle ouvre le `books.db`
de BDMan (PC, VT17) sans jamais y toucher. Aucune donnée n'est envoyée sur Internet. Le dépôt ne contient que des données de démo inventées.

| Onglet | Contenu |
|---|---|
| QG | Lu total et Nombre lu, objectif et date d'arrivée, période en cours, années de lecture, BD en cours |
| Mes BD | Recherche dans tout : lues, à lire, gardées. Fiche avec tomes lus, sur disque, parus, note des lecteurs |
| À trouver | Suites sorties des séries gardées, tomes manquants de la collection, liste à partager |
| Quoi lire | La machine à BD et le classement |
| Stats | Catégories, années, pile à lire, part gardée |

## Mettre les données à jour

1. PC : ferme BDMan, pour que le fichier soit complet.
2. Envoie `BDData/books.db` sur le téléphone : Google Drive, câble ou mail.
3. Téléphone : touche la date en haut à droite, puis **Ouvrir books.db**.
   Une fois l'appli installée, tu peux aussi partager le fichier depuis Drive ou Gmail vers BDMan.

## Remplacer l'ancienne version sur GitHub

1. Dans le dépôt : **Add file > Upload files**, glisse tout le contenu du zip (fichiers et dossiers `fonts`, `icons`, `sql`, `themes`), puis **Commit changes**.
2. Supprime les fichiers de l'ancienne version, devenus inutiles : `app.js`, `db.js`, `logic.js`, `styles.css`, `demo.db`.
3. Une à deux minutes plus tard, ferme et rouvre l'appli sur le téléphone avec Internet.

Première installation : **Settings > Pages**, Source = Deploy from a branch, Branch = main, dossier / (root). Puis ouvre l'adresse
dans Chrome sur le téléphone, menu **⋮ > Installer l'application**.

## Fichiers

- `index.html`, `mobile.css`, `mobile.js` : écrans et thèmes
- `calc.js` : calculs des périodes, mêmes règles que `core/stats_logic.py` et `core/challenge_logic.py`
- `titles.js`, `library.js` : rapprochement entre les BD, les dossiers et Bedetheque, porté de `core/bdt/bd_titles.py`,
  `core/bdt/bd_core.py`, `core/crosscheck.py` et `core/stats_adv_insights.py`. **Si une règle change sur le PC, la changer aussi ici.**
- `store.js` : lecture de `books.db` et stockage sur le téléphone
- `sql/` : sql.js 1.17.0, lecteur SQLite (licence MIT)
- `sw.js` : hors ligne. **Changer `VERSION` à chaque modification d'un fichier.**
- `themes/`, `fonts/` : visuels des quatre thèmes (polices sous licence OFL, voir `fonts/OFL-*.txt`)
