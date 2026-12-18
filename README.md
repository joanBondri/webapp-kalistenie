# Calisthénie

Web app personnelle de calisthénie, installée sur l'écran d'accueil d'un iPhone. Elle fonctionne hors ligne et garde toutes les données sur le téléphone.

Le dossier `app/` est le site publié tel quel : HTML, CSS et modules JavaScript, sans dépendance ni étape de build.

## Lancer en local

Il faut Node 20 ou plus.

```sh
npm start        # http://localhost:8080
npm test         # tests unitaires (node --test)
```

## Modifier l'appli

Après chaque modification d'un fichier de `app/`, mets à jour la liste des fichiers en cache et la version du cache :

```sh
npm run cache-version
```

La commande réécrit le bloc généré de `app/sw.js`. Si elle est oubliée, `npm test` échoue et le déploiement ne part pas. C'est ce changement de version qui fait apparaître le bandeau « Nouvelle version disponible » sur le téléphone.

## Déployer

Chaque push sur `main` lance les tests, puis publie `app/` sur GitHub Pages (`.github/workflows/deploy.yml`). L'adresse du site est indiquée dans l'onglet Actions du dépôt, à la fin du déploiement.

## Installer sur l'iPhone

1. Ouvre l'adresse du site dans Safari.
2. Touche Partager, puis « Sur l'écran d'accueil ».
3. Lance l'appli depuis son icône.

Installe l'appli avant la première séance : Safari et l'appli installée ne partagent pas leurs données. Supprimer l'icône peut effacer les données, donc exporte une sauvegarde avant.

## Mettre à jour l'appli sur l'iPhone

Quand une nouvelle version est déployée, l'appli la télécharge en arrière-plan et affiche le bandeau « Nouvelle version disponible ». Touche « Recharger » pour l'utiliser. Le numéro de version est affiché en bas de l'écran.

## Exporter une sauvegarde

1. Accueil, puis Réglages.
2. « Exporter mes données ».
3. Dans la feuille de partage, choisis « Enregistrer dans Fichiers ».

Le fichier `calisthenie-AAAA-MM-JJ.json` contient toutes les séances et tous les réglages. C'est la seule sauvegarde. Pour la restaurer : Réglages, « Importer une sauvegarde ». Le fichier est vérifié avant de remplacer quoi que ce soit.

## Organisation du code

| Fichier | Rôle |
| --- | --- |
| `app/js/schema.js` | Version du schéma, valeurs par défaut, migration, validation |
| `app/js/storage.js` | Seul accès au stockage du téléphone |
| `app/js/backup.js` | Export et import du fichier de sauvegarde |
| `app/js/screens/` | Un fichier par écran |
| `app/sw.js` | Service worker : cache de l'appli et mise à jour |
| `tools/` | Serveur local, version du cache, source de l'icône |
| `test/` | Tests unitaires |

Les idées hors périmètre sont notées dans `IDEES.md`.
