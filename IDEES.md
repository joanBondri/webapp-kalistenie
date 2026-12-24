# Idées hors périmètre

Idées notées en cours de route. Rien de ce qui est ici n'est codé.

## Version 2 : bilan du parcours complet (24 décembre 2026)

Par ordre de priorité.

1. **Série max trompeuse** : elle est préremplie avec la cible, donc un tap machinal enregistre une fausse série max. « À battre » montre la cible, pas le nombre qui fait monter la cible.
2. **Écran de série vide** : y mettre le dernier résultat, la série suivante et « Annuler la dernière série ».
3. **Fin de repos sans le son** : le jaune ne dure que 3 secondes. Le garder jusqu'au premier tap, et changer de couleur sur les 10 dernières secondes.
4. **Variantes** : échelle de difficulté par mouvement, avec passage à la suivante quand la cible est assez haute. Le champ `variant` existe déjà, mais le moteur ne calcule qu'un état par mouvement.
5. **Progression** : baisser après deux échecs plutôt qu'un, repérer une stagnation, tenir compte du ressenti, aujourd'hui enregistré sans être utilisé.
6. **Choix des mouvements** : les cinq sont obligatoires, dans les tests comme dans les séances.
7. **Courbes** : une par mouvement dans l'historique.
8. **Rythme** : objectif de séances par semaine et régularité sur l'accueil.
9. **Sauvegarde** : rappel d'export, voir plus bas.
10. **Rangement** : Réglages dépasse cinq écrans de haut, avec « Tout effacer » en premier. Sur un écran de 600 px de haut, « Démarrer la séance » passe sous le bord.

## Séance

- **Annuler la dernière série** : revenir sur une série validée par erreur sans attendre le récap.
- **Dernier résultat sous la cible** : afficher sur la série ce qui a été fait à la séance précédente.
- **Recommencer une tenue** : un bouton « Recommencer » pendant le décompte du gainage.
- **Vibration à la fin du repos** : impossible aujourd'hui, Safari sur iPhone ne donne pas accès au vibreur.
- **Signal par-dessus la musique** : aujourd'hui c'est la musique ou le signal. Essayer sur l'iPhone une session audio de type « ambient » ou « transient », qui se mélange aux autres applis ; probablement muette en mode silencieux et téléphone verrouillé.

## Notifications

- **Notification à la fin du repos** : demande un serveur d'envoi, écarté par le brief. Une web app ne peut pas programmer seule une notification.
- **Chrono dans les notifications** : les comptes à rebours de l'écran verrouillé sont réservés aux applis natives. L'équivalent actuel est la lecture audio « Repos » visible sur l'écran verrouillé.

## Méthode

- **Rythme conseillé** : rappeler sur l'accueil depuis combien de jours date la dernière séance par rapport à un rythme choisi.
- **Séries plus proches du max** : une cible par défaut plus haute pour les mouvements à beaucoup de reps, où 60 % laisse une grande réserve.
- **Tirage et arrière des jambes** : un deuxième mouvement de tirage et un mouvement pour l'arrière des jambes, avec les variantes de la V2.

## Sauvegarde

- **Rappel d'export** : afficher sur l'accueil « Dernière sauvegarde il y a N jours » quand l'export date de plus d'un mois, puisque c'est la seule sauvegarde.

## Historique

- **Séries ratées en évidence** : dans le détail d'une séance, marquer en rouge les séries faites sous la cible.
- **Séries regroupées par tour** : dans le détail d'une séance, un bloc par tour plutôt qu'une longue liste.
- **Durée dans la liste** : afficher la durée de chaque séance dans la liste de l'historique.

## Réglages

- **Repos en minutes** : afficher « 1 min 30 » à côté du champ en secondes.
- **Exemple par mouvement** : une ligne du type « cible 6 : monte si ta série max fait 9 » sous chaque réglage de progression.
- **Annuler le dernier changement** : un bouton pour revenir à la valeur d'avant.
