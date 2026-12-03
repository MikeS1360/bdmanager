# BD Manager mobile

Web app installable (PWA) pour Android, compagnon de BDManager PC (V130).
Elle ouvre **le même fichier `books.db`** que l'appli PC, le garde sur le téléphone et marche hors ligne.
Aucune donnée n'est envoyée sur Internet. Le dépôt ne contient pas ta base, seulement une démo inventée (`demo.db`).

## Mettre en ligne sur GitHub Pages (une fois, environ 5 minutes)

1. Sur github.com : bouton **New** (nouveau dépôt). Nom : `bdmanager-mobile`. Visibilité : **Public**
   (GitHub Pages gratuit l'exige ; ta base n'y est pas). Ne coche rien d'autre, puis **Create repository**.
2. Dans le dépôt vide : lien **uploading an existing file**. Glisse **tout le contenu** du dossier
   `bdman-mobile` (les fichiers ET le dossier `icons`, pas le dossier lui-même). Puis **Commit changes**.
3. **Settings > Pages** : sous « Build and deployment », Source = **Deploy from a branch**,
   Branch = **main**, dossier **/ (root)**, puis **Save**.
4. Une à deux minutes plus tard, l'adresse apparaît en haut de la page Pages :
   `https://TON-PSEUDO.github.io/bdmanager-mobile/`

## Installer sur le téléphone

1. Ouvre l'adresse dans **Chrome** sur Android.
2. Menu **⋮ > Installer l'application** (ou le bouton « Installer » de l'onglet Données).
3. L'icône BD apparaît sur l'écran d'accueil. Après la première ouverture, l'appli marche sans Internet.

## Aller-retour avec le PC

Règle : on ne modifie les BD qu'à un seul endroit à la fois. Le fichier qui arrive remplace l'autre en entier.

**PC → téléphone**
1. Ferme BDManager sur le PC.
2. Envoie `BDData/books.db` sur le téléphone (Google Drive, câble USB, e-mail…).
3. Appli mobile > Données > **Importer un books.db du PC**.

**Téléphone → PC**
1. Appli mobile > Données > **Exporter pour le PC** : `books_AAAAMMJJ_HHMMSS_mobile.db` arrive dans Téléchargements.
2. Copie ce fichier dans `BDData/backup_data` sur le PC.
3. BDManager > **♻️ Restaurer** (PIN) > choisis le fichier `…_mobile.db`.
   BDManager copie d'abord ta base actuelle en « avant restauration » : rien n'est perdu.

## Ce qui est sur le téléphone, et ce qui reste sur le PC

| Sur le téléphone | Reste sur le PC |
|---|---|
| Quartier Général : NOMBRE-LU, LU-TOTAL, période en cours, projection, record | Clôture d'année / nouvelle période (PIN) |
| Challenge 10 000 (routes, date d'arrivée), feu d'artifice à chaque centaine | Synchro des dossiers, Doublons, Analyse (accès aux disques) |
| Les 4 listes : recherche, filtres, ajout, édition, suppression, « +1 tome » | Mesure Stats Advanced (comptage des dossiers) |
| Migrations ONE-SHOT → DYPTIQUE → SÉRIE, avertissements (baisse des stats, doublon) | Export Excel, Résumé PDF, backups automatiques |
| Catégories (stats, ajout, renommage), Tâches, Idées/Bugs | Versioning |
| Stats Advanced en lecture, journal des modifs, annulation, export/import | |

## Mettre à jour l'appli

Remplace les fichiers dans le dépôt GitHub et change `VERSION` dans `sw.js` (ex. `bdman-mobile-v2`).
Le téléphone propose « Mettre à jour » dans l'onglet Données.

## Fichiers

- `index.html`, `styles.css`, `app.js` : interface
- `logic.js` : calculs repris de `core/stats_logic.py` et `core/challenge_logic.py` (vérifiés identiques au Python)
- `db.js` : lecture/écriture du books.db (sql.js) et stockage sur le téléphone (IndexedDB)
- `sw.js`, `manifest.webmanifest`, `icons/` : installation et hors ligne
- `demo.db` : données inventées pour essayer
