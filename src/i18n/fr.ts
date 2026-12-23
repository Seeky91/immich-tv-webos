import {countries} from './countries.fr';
import type {LanguagePack, Messages} from './types';

// A non-breaking space (\u00A0) goes before : ; ! ? » and after «. The narrow one (\u202F) is
// missing from the app's font.
const messages: Messages = {
	// Common
	loading: 'Chargement…',
	tryAgain: 'Réessayer',
	cancel: 'Annuler',
	back: 'Retour',
	clear: 'Effacer',
	slideshow: 'Diaporama',
	itemCount: {one: '{count} élément', other: '{count} éléments'},

	// Menu
	menuPhotos: 'Photos',
	menuExplore: 'Explorer',
	menuAlbums: 'Albums',
	menuFavorites: 'Favoris',
	menuSearch: 'Recherche',
	menuAccount: 'Compte',

	// Photo grid
	today: 'Aujourd’hui',
	yesterday: 'Hier',
	previewUnavailable: 'Aperçu indisponible',
	photosNotLoaded: 'Impossible de charger ces photos.',
	monthNotLoaded: 'Échec du chargement',
	nothingYet: 'Rien à afficher pour l’instant.',

	// Albums
	albumsLoading: 'Chargement des albums…',
	albumsNone: 'Aucun album.',
	albumCount: {one: '{count} album', other: '{count} albums'},
	albumCountFound: {one: '{found} sur {count} album', other: '{found} sur {count} albums'},
	albumFind: 'Chercher un album',
	albumFindHint: 'Une partie du nom suffit',
	albumNoMatch: 'Aucun album ne correspond à «\u00A0{query}\u00A0»',
	albumEmpty: 'Cet album est vide.',
	albumSort: 'Trier les albums',
	albumSortLatest: 'Photos récentes',
	albumSortName: 'A–Z',
	albumSortAdded: 'Récemment ajoutés',
	albumJumpToLetter: 'Aller à une lettre',
	albumJumpToYear: 'Aller à une année',

	// Explore
	seeAll: 'Tout voir',
	library: 'Bibliothèque',
	videos: 'Vidéos',
	recentlyAdded: 'Récemment ajoutés',
	archive: 'Archive',
	videosEmpty: 'Aucune vidéo pour l’instant.',
	videosLatest: 'Les {count} plus récentes',
	archiveEmpty: 'L’archive est vide.',

	// Favorites
	favoritesEmpty: 'Aucun favori pour l’instant',
	favoritesEmptyHint: 'Touchez le cœur d’une photo dans Immich, sur téléphone ou ordinateur\u00A0: elle s’affichera ici.',

	// People
	people: 'Personnes',
	peopleLoading: 'Chargement des personnes…',
	peopleNone: 'Aucune personne. Immich les trouve dans vos photos.',
	personUnnamed: 'Sans nom',
	personUnnamedHint: 'Donnez-leur un nom dans Immich, sur ordinateur ou téléphone, pour les voir en haut de cette page.',
	photoCount: {one: '{count} photo', other: '{count} photos'},
	photoCountIn: {one: '{count} photo, {year}', other: '{count} photos, {year}'},
	photoCountBetween: {one: '{count} photo, de {from} à {to}', other: '{count} photos, de {from} à {to}'},

	// Places
	places: 'Lieux',
	placesLoading: 'Chargement des lieux…',
	placesNone: 'Aucun lieu. Seules les photos géolocalisées apparaissent ici.',
	placeCount: {one: '{count} lieu', other: '{count} lieux'},
	placeCountries: {one: 'dans {count} pays', other: 'dans {count} pays'},
	placeEmpty: 'Aucune photo pour ce lieu.',

	// Search
	searchPhotos: 'Chercher une photo',
	searchPhotosHint: 'Décrivez-la\u00A0: «\u00A0chien sur la plage\u00A0», «\u00A0gâteau d’anniversaire\u00A0»',
	searchStart: 'Choisissez une personne ou lancez une recherche',
	searchLoading: 'Recherche en cours…',
	searchNoResults: 'Aucun résultat.',

	// Viewer
	viewerRotate: 'Pivoter',
	viewerClose: 'Fermer',
	viewerPrevious: 'Précédent',
	viewerNext: 'Suivant',
	videoPlay: 'Lire la vidéo',
	videoNotPlayed: 'Impossible de lire cette vidéo.',
	photoNotDisplayed: 'Impossible d’afficher cette photo.',

	// Slideshow
	slideshowPlay: 'Lecture',
	slideshowPause: 'Pause',
	slideshowShuffleOn: 'Ordre aléatoire activé',
	slideshowShuffleOff: 'Ordre aléatoire désactivé',
	slideshowInterval: 'Durée par photo',
	slideshowSeconds: '{seconds}\u00A0s',
	slideshowMinutes: '{minutes}\u00A0min',
	slideshowExit: 'Quitter',
	slideshowEmpty: 'Aucune photo à afficher.',
	slideshowNotLoaded: 'Impossible de charger les photos. Nouvel essai en cours…',

	// Accounts
	accounts: 'Comptes',
	accountAdd: 'Ajouter un compte',
	accountDefault: 'PAR DÉFAUT',
	accountSwitch: 'Utiliser ce compte',
	accountSetDefault: 'Définir par défaut',
	accountSignOut: 'Se déconnecter',
	accountSignOutConfirm: 'Se déconnecter de {account}\u00A0?',
	accountRemove: 'Retirer',
	accountRemoveConfirm: 'Retirer {account}\u00A0?',
	accountSignInAgain: 'Se reconnecter',
	accountNewKey: 'Saisir une nouvelle clé',
	welcomeTitle: 'Bienvenue dans Immich pour TV',
	welcomeText: 'Ajoutez votre compte Immich pour voir vos photos.',

	// Sign-in form
	signInPhone: 'Téléphone',
	signInEmail: 'E-mail',
	signInApiKey: 'Clé API',
	signInUrl: 'Adresse du serveur',
	signInPassword: 'Mot de passe',
	signInClearUrl: 'Effacer l’adresse',
	signInClearEmail: 'Effacer l’e-mail',
	signInClearPassword: 'Effacer le mot de passe',
	signInClearApiKey: 'Effacer la clé API',
	signInUrlShortcuts: 'Raccourcis pour l’adresse',
	signInConnect: 'Se connecter',
	signInConnecting: 'Connexion…',
	signInUrlInvalid: 'L’adresse du serveur doit commencer par http:// ou https://',
	signInFieldsMissing: 'Remplissez tous les champs',
	signInKeyMissing: 'Saisissez l’adresse du serveur et la clé API',

	// Phone sign-in
	pairingStep1: '1. Connectez votre téléphone au même Wi-Fi que cette TV',
	pairingStep2Scan: '2. Scannez l’image, ou ouvrez',
	pairingStep2Enter: 'et saisissez le code',
	pairingStep3: '3. Connectez-vous à votre serveur Immich',
	pairingCode: 'Code',
	pairingWaiting: 'En attente de votre téléphone…',
	pairingPreparing: 'Préparation de la connexion par téléphone…',
	pairingFinishing: 'Connexion…',
	pairingExpired: 'Le code a expiré. Recommencez.',
	pairingLost: 'La connexion par téléphone s’est interrompue.',
	pairingNotStarted: 'Impossible de lancer la connexion par téléphone',
	pairingNotStartedDetail: 'Impossible de lancer la connexion par téléphone\u00A0: {detail}',
	pairingNoNetwork: 'Cette TV n’est pas connectée au réseau',
	pairingRefused: 'Le serveur a refusé la connexion par téléphone. Réessayez.',

	// What a refused or failed sign-in says
	authNoAnswer: 'Serveur injoignable. Vérifiez l’adresse, et que votre serveur Immich accepte les requêtes de cette app (CORS).',
	authNoAnswerHttps: 'Serveur injoignable. Vérifiez l’adresse, le certificat (pas auto-signé), et qu’Immich accepte cette app (CORS).',
	authNoAnswerKnown: 'Serveur injoignable. Vérifiez qu’il est en marche et que cette TV est connectée au réseau.',
	authNoAnswerKnownHttps: 'Serveur injoignable. Vérifiez qu’il est en marche, que son certificat est valide et que cette TV est connectée au réseau.',
	authNotImmich: 'Le serveur a répondu, mais pas comme Immich. Vérifiez l’adresse, et toute page de connexion placée devant Immich.',
	authBadKey: 'Clé API incorrecte',
	authBadPassword: 'E-mail ou mot de passe incorrect',
	authNoPasswords: 'Ce serveur n’accepte pas les mots de passe. Créez une clé API dans Immich, puis utilisez l’onglet Clé API.',
	authBadRequest: 'Le serveur a répondu 400. Vérifiez l’e-mail et l’adresse du serveur.',
	authStatus: 'Le serveur a répondu {status}',
	authStatusDetail: 'Le serveur a répondu {status}\u00A0: {detail}',
	authKeyRefused: 'Le serveur n’accepte plus cette clé API.',
	authSessionEnded: 'Votre session a expiré.',

	// What a failed request says
	errorSignInAgain: 'Reconnectez-vous.',
	errorDenied: 'Accès refusé.',
	errorNotFound: 'Contenu introuvable.',
	errorServerDown: 'Serveur indisponible. Réessayez plus tard.',
	errorNoAnswer: 'Serveur injoignable.',
	errorUnknown: 'Un problème est survenu.',
	errorCrash: 'Un problème est survenu',
};

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const SHORT_MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const SHORT_WEEKDAYS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const dayOfMonth = (day: number) => (day === 1 ? '1er' : day);

export const fr: LanguagePack = {
	name: 'Français',
	locale: 'fr-FR',
	messages,
	isSingular: (count) => count < 2,
	thousandsSeparator: '\u00A0',
	months: SHORT_MONTHS,
	formatDate: ({weekday, day, month, year}) => `${WEEKDAYS[weekday]} ${dayOfMonth(day)} ${MONTHS[month]} ${year}`,
	formatDay: ({weekday, day, month, year}, isThisYear) => `${SHORT_WEEKDAYS[weekday]} ${dayOfMonth(day)} ${SHORT_MONTHS[month]}${isThisYear ? '' : ` ${year}`}`,
	countries,
	sandstone: {
		More: 'Plus',
		'go to previous': 'Retour',
		'Exit app': 'Quitter l’application',
		Loading: 'Chargement',
		// Fields and the keyboard that opens over them
		'Input field': 'Champ de saisie',
		character: 'caractère',
		characters: 'caractères',
		hidden: 'masqué',
		'Please enter a valid value.': 'Saisissez une valeur valide.',
		backspace: 'Effacer',
		Submit: 'Valider',
		// Video player
		Play: 'Lecture',
		Pause: 'Pause',
		Previous: 'Précédent',
		Next: 'Suivant',
		'jump to': 'aller à',
		// Sliders
		'From {startValue} to {lastValue}': 'De {startValue} à {lastValue}',
		'change a value with up down button': 'haut et bas pour changer la valeur',
		'change a value with left right button': 'gauche et droite pour changer la valeur',
		// Lists and scrolling
		'{total} items in total': '{total} éléments au total',
		UP: 'HAUT',
		DOWN: 'BAS',
		LEFT: 'GAUCHE',
		RIGHT: 'DROITE',
		UPMOST: 'TOUT EN HAUT',
		DOWNMOST: 'TOUT EN BAS',
		LEFTMOST: 'TOUT À GAUCHE',
		RIGHTMOST: 'TOUT À DROITE',
		'press ok button to read text': 'appuyez sur OK pour lire le texte',
		'scroll left or right with left right button': 'gauche et droite pour faire défiler',
		'scroll up or down with up down button': 'haut et bas pour faire défiler',
		'Press the left/right button to move or press the up button to select other options.':
			'Appuyez sur gauche ou droite pour déplacer, ou sur haut pour d’autres options.',
		'Press the OK button to move or press the up button to select other options.':
			'Appuyez sur OK pour déplacer, ou sur haut pour d’autres options.',
		'{selectedItem} moved to the left of {neighborItem}': '{selectedItem} déplacé à gauche de {neighborItem}',
		'{selectedItem} moved to the right of {neighborItem}': '{selectedItem} déplacé à droite de {neighborItem}',
		'Movement completed': 'Déplacement terminé',
	},
};
