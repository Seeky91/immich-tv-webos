import type {LanguagePack} from './types';

/**
 * Every text of the app, in English: the reference the other languages are checked against.
 * `{name}` is replaced by a parameter. A text that counts has two forms, picked with `{count}`.
 */
export const messages = {
	// Common
	loading: 'Loading…',
	tryAgain: 'Try again',
	cancel: 'Cancel',
	back: 'Back',
	clear: 'Clear',
	slideshow: 'Slideshow',
	itemCount: {one: '{count} item', other: '{count} items'},

	// Menu
	menuPhotos: 'Photos',
	menuExplore: 'Explore',
	menuAlbums: 'Albums',
	menuFavorites: 'Favorites',
	menuSearch: 'Search',
	menuAccount: 'Account',

	// Photo grid
	today: 'Today',
	yesterday: 'Yesterday',
	previewUnavailable: 'Preview unavailable',
	photosNotLoaded: 'Couldn’t load these photos.',
	monthNotLoaded: 'Couldn’t load',
	nothingYet: 'Nothing here yet.',

	// Albums
	albumsLoading: 'Loading albums…',
	albumsNone: 'No albums found.',
	albumCount: {one: '{count} album', other: '{count} albums'},
	albumCountFound: {one: '{found} of {count} album', other: '{found} of {count} albums'},
	albumFind: 'Find an album',
	albumFindHint: 'Part of the name is enough',
	albumNoMatch: 'No album matches “{query}”',
	albumEmpty: 'This album is empty.',
	albumSort: 'Sort albums',
	albumSortLatest: 'Latest photos',
	albumSortName: 'A–Z',
	albumSortAdded: 'Recently added',
	albumJumpToLetter: 'Jump to a letter',
	albumJumpToYear: 'Jump to a year',

	// Explore
	seeAll: 'See all',
	library: 'Library',
	videos: 'Videos',
	recentlyAdded: 'Recently added',
	archive: 'Archive',
	videosEmpty: 'No videos yet.',
	videosLatest: 'The latest {count}',
	archiveEmpty: 'The archive is empty.',

	// Favorites
	favoritesEmpty: 'No favorites yet',
	favoritesEmptyHint: 'Tap the heart on a photo in Immich, on a phone or a computer, and it shows up here.',

	// People. A person's page tells how many photos and, when there are some, the years they span.
	people: 'People',
	peopleLoading: 'Loading people…',
	peopleNone: 'No people found. Immich finds them in your photos.',
	personUnnamed: 'No name',
	personUnnamedHint: 'Name them in Immich, on a computer or a phone, to see them at the top of this page.',
	photoCount: {one: '{count} photo', other: '{count} photos'},
	photoCountIn: {one: '{count} photo, {year}', other: '{count} photos, {year}'},
	photoCountBetween: {one: '{count} photo, {from} to {to}', other: '{count} photos, {from} to {to}'},

	// Places
	places: 'Places',
	placesLoading: 'Loading places…',
	placesNone: 'No places found. Photos need location data to appear here.',
	placeCount: {one: '{count} place', other: '{count} places'},
	placeCountries: {one: 'in {count} country', other: 'in {count} countries'},
	placeEmpty: 'No photos found for this place.',

	// Search
	searchPhotos: 'Search your photos',
	searchPhotosHint: 'Describe them: “dog on the beach”, “birthday cake”',
	searchStart: 'Choose a person or search your photos',
	searchLoading: 'Searching…',
	searchNoResults: 'No results found.',

	// Viewer
	viewerRotate: 'Rotate',
	viewerClose: 'Close',
	viewerPrevious: 'Previous',
	viewerNext: 'Next',
	videoPlay: 'Play the video',
	videoNotPlayed: 'This video can’t be played.',
	photoNotDisplayed: 'This photo can’t be displayed.',

	// Slideshow
	slideshowPlay: 'Play',
	slideshowPause: 'Pause',
	slideshowShuffleOn: 'Shuffle on',
	slideshowShuffleOff: 'Shuffle off',
	slideshowInterval: 'Interval',
	slideshowSeconds: '{seconds} s',
	slideshowMinutes: '{minutes} min',
	slideshowExit: 'Exit',
	slideshowEmpty: 'No photos to show.',
	slideshowNotLoaded: 'Couldn’t load the photos. Trying again…',

	// Accounts
	accounts: 'Accounts',
	accountAdd: 'Add account',
	accountDefault: 'DEFAULT',
	accountSwitch: 'Switch',
	accountSetDefault: 'Set as default',
	accountSignOut: 'Sign out',
	accountSignOutConfirm: 'Sign out of {account}?',
	accountRemove: 'Remove',
	accountRemoveConfirm: 'Remove {account}?',
	accountSignInAgain: 'Sign in again',
	accountNewKey: 'Enter a new key',
	welcomeTitle: 'Welcome to Immich for TV',
	welcomeText: 'Add your Immich account to start browsing.',

	// Sign-in form
	signInPhone: 'Phone',
	signInEmail: 'Email',
	signInApiKey: 'API Key',
	signInUrl: 'Server URL',
	signInPassword: 'Password',
	signInClearUrl: 'Clear URL',
	signInClearEmail: 'Clear Email',
	signInClearPassword: 'Clear Password',
	signInClearApiKey: 'Clear API Key',
	signInUrlShortcuts: 'URL shortcuts',
	signInConnect: 'Connect',
	signInConnecting: 'Connecting…',
	signInUrlInvalid: 'Server URL must start with http:// or https://',
	signInFieldsMissing: 'Please fill in all fields',
	signInKeyMissing: 'Please enter both URL and API key',

	// Phone sign-in. The address of the page to open is shown between the two halves of step 2.
	pairingStep1: '1. Connect your phone to the same Wi-Fi as this TV',
	pairingStep2Scan: '2. Scan the code — or visit',
	pairingStep2Enter: 'and enter the code below',
	pairingStep3: '3. Sign in to your Immich server',
	pairingCode: 'Code',
	pairingWaiting: 'Waiting for your phone…',
	pairingPreparing: 'Preparing phone sign-in…',
	pairingFinishing: 'Signing in…',
	pairingExpired: 'The code expired. Start again.',
	pairingLost: 'Lost contact with the pairing service.',
	pairingNotStarted: 'Could not start phone sign-in',
	// {detail} is technical, in English: the service, or the TV's bus, says what went wrong.
	pairingNotStartedDetail: '{detail}',
	pairingNoNetwork: 'TV has no network address',
	pairingRefused: 'The server rejected the phone sign-in session. Try again.',

	// What a refused or failed sign-in says
	authNoAnswer: "Couldn't reach the server. Verify the URL and that your Immich server allows requests from this app (CORS).",
	authNoAnswerHttps: "Couldn't reach the server. Verify the URL, its certificate (not self-signed) and that Immich allows this app (CORS).",
	authNoAnswerKnown: "Couldn't reach the server. Check that it is running and that this TV is online.",
	authNoAnswerKnownHttps: "Couldn't reach the server. Check that it is running, that its certificate is valid and that this TV is online.",
	authNotImmich: 'The server answered, but not like Immich. Check the URL, and any sign-in page placed in front of Immich.',
	authBadKey: 'Invalid API key',
	authBadPassword: 'Invalid email or password',
	authNoPasswords: "This server doesn't accept passwords. Create an API key in Immich, then use the API Key tab.",
	authBadRequest: 'Server returned 400. Check the email address and the server URL.',
	authStatus: 'Server returned {status}',
	authStatusDetail: 'Server returned {status}: {detail}',
	authKeyRefused: 'The server no longer accepts this API key.',
	authSessionEnded: 'Your session has ended.',

	// What a failed request says
	errorSignInAgain: 'Please sign in again.',
	errorDenied: 'Access denied.',
	errorNotFound: 'Content not found.',
	errorServerDown: 'Server unavailable. Please try again later.',
	errorNoAnswer: 'Unable to reach the server.',
	errorUnknown: 'Something went wrong.',
	errorCrash: 'Something went wrong',
} as const;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const en: LanguagePack = {
	name: 'English',
	locale: 'en-US',
	messages,
	isSingular: (count) => count === 1,
	thousandsSeparator: ',',
	months: MONTHS,
	formatDate: ({weekday, day, month, year}) => `${WEEKDAYS[weekday]}, ${MONTHS[month]} ${day}, ${year}`,
	formatDay: ({weekday, day, month, year}, isThisYear) => `${WEEKDAYS[weekday]!.slice(0, 3)}, ${MONTHS[month]} ${day}${isThisYear ? '' : `, ${year}`}`,
	countries: {},
	sandstone: {},
};
