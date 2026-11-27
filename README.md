# ProspectNow — première version fonctionnelle

Application web progressive (PWA) pour PC et Android.

## Fonctions incluses
- Recherche d'une commune française et d'un rayon de 1 à 100 km
- Recherche de sites/objets industriels OpenStreetMap via Overpass
- Carte interactive et marqueurs colorés par statut
- Liste filtrable, fiche modifiable, coordonnées, téléphone, e-mail, site web, notes
- Changement de statut depuis la fiche ou directement dans la fenêtre du marqueur
- Ouverture de Waze avec la destination sélectionnée
- Ajout manuel de sites
- Export CSV
- Enregistrement local dans le navigateur
- Installation PWA sur Android et PC compatible

## Lancer sur PC
1. Décompresser l'archive.
2. Pour une utilisation de test simple, ouvrir `index.html` dans un navigateur moderne. La recherche réseau peut fonctionner, mais l'installation PWA et le service worker nécessitent un serveur HTTP/HTTPS.
3. Pour une installation complète, déposer le dossier sur un hébergement HTTPS (par exemple GitHub Pages) ou lancer un serveur local.
   Avec Python installé, depuis ce dossier : `python -m http.server 8000`
   Puis ouvrir `http://localhost:8000`.

## Installer sur Android
1. Héberger l'application en HTTPS.
2. Ouvrir l'adresse dans Chrome Android.
3. Menu ⋮ → « Installer l'application » ou « Ajouter à l'écran d'accueil ».

## Important — version 1
- Les fiches et statuts sont enregistrés dans le stockage local du navigateur. Il n'y a pas encore de synchronisation PC ↔ Android ni de compte utilisateur.
- La recherche dépend de services publics OpenStreetMap/Nominatim/Overpass, qui peuvent ralentir, limiter ou refuser les requêtes. Respecter leurs politiques d'utilisation.
- Les données OSM ne garantissent pas la présence de toutes les entreprises industrielles. Cette recherche repère des objets cartographiques tagués comme industriels, pas un annuaire exhaustif d'entreprises.
- Téléphone et e-mail ne sont affichés que s'ils sont renseignés dans OpenStreetMap; ils seront souvent à compléter.
- Une adresse de commune est géocodée au centre/localité retournée par Nominatim. Le rayon est calculé autour de ce point.
- Leaflet et le fond de carte Esri World Street Map sont chargés depuis Internet. Le fond CARTO utilise les données OpenStreetMap avec attribution.


Fond de carte de cette version : Esri World Street Map (service public ArcGIS, sans clé API dans l'URL). Consultez les conditions d'utilisation du fournisseur si vous déployez l'application à grande échelle.

## Filtrage v1.3
La recherche cible désormais les sites industriels, entrepôts/logistique, centres commerciaux, concessions automobiles, garages/réparation automobile et véhicules industriels. Les tags génériques `craft` et les boutiques ordinaires ne sont plus recherchés. La couverture dépend du renseignement des données OpenStreetMap locales.
