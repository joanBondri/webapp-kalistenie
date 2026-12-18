# Calisthénie

Web app personnelle de calisthénie, installée sur l'écran d'accueil d'un iPhone. Elle fonctionne hors ligne et garde toutes les données sur le téléphone.

Le dossier `app/` est le site publié tel quel : HTML, CSS et modules JavaScript, sans dépendance ni étape de build.

## Ce que fait l'appli

Cinq mouvements au poids de corps : tractions, dips, pompes, squats, et un gainage à la barre (suspendu, jambes relevées, tenu sans bouger et compté en secondes).

- **Séance 0** : un test guidé des cinq max, avec 5 minutes de repos entre deux tests. Les max donnent les cibles de départ.
- **Séance normale** : un circuit de plusieurs tours. Chaque mouvement se fait à sa cible, et le dernier tour est une série max.
- **Séance plancher** : un seul tour à la cible, environ 10 minutes. Elle compte comme séance faite et ne change aucune cible.
- **Chrono de repos** : il démarre tout seul après chaque série et reste juste si le téléphone est verrouillé. À la fin, la série suivante s'affiche d'elle-même, avec un signal sonore et un écran jaune quelques secondes.
- **Historique** : toutes les séances, et pour chaque mouvement le max actuel comparé au premier test.
- **Réglages** : les paramètres du calcul des cibles, l'export et l'import.

Après une séance normale, la cible de chaque mouvement suit une seule règle :

1. une série à la cible ratée, ou une série max sous la cible : la cible baisse ;
2. sinon, une série max qui dépasse la cible d'au moins la marge : la cible monte ;
3. sinon elle ne change pas.

Le pas et la marge se règlent par mouvement dans Réglages. Un changement compte à partir de la séance suivante, sans rien recalculer dans le passé.

## Lancer en local

Il faut Node 20 ou plus.

```sh
npm start        # http://localhost:8080
npm test         # tests unitaires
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
| `app/js/engine.js` | Moteur de progression : séance à faire, nouvelles cibles, relecture de tout l'historique |
| `app/js/session.js` | Déroulé d'une séance, étape par étape, enregistré à chaque étape |
| `app/js/timer.js` | Calcul des durées à partir d'heures de fin, jamais d'un décompte |
| `app/js/device.js` | Écran allumé pendant la séance, sons |
| `app/js/backup.js` | Export et import du fichier de sauvegarde |
| `app/js/labels.js` | Noms des mouvements et textes communs |
| `app/js/ui.js` | Briques d'interface : boutons, compteur, confirmation |
| `app/js/screens/` | Un fichier par écran |
| `app/js/*-view.js`, `app/js/settings-form.js` | Ce que chaque écran affiche, sans toucher à la page, donc testable |
| `app/sw.js` | Service worker : cache de l'appli et mise à jour |
| `tools/` | Serveur local, version du cache, source de l'icône |
| `test/` | Tests unitaires |

Les max et les cibles ne sont jamais enregistrés : ils sont recalculés à partir de l'historique des séances à chaque affichage. Supprimer une séance ou importer une sauvegarde les remet donc à jour tout seul.

Les idées hors périmètre sont notées dans `IDEES.md`.
