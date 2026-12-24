// The photo library the fake server holds. Everything in it is invented, and it is the same at the start of every journey.
// Photos are numbered from 0, the newest: a journey can say "photo 12" and find its number on the picture.

const PHOTO = 'a';
const ALBUM = 'b';
const PERSON = 'c';
const USER = 'e';

const uuid = (kind, number) => `${kind}0000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
export const numberOf = (id) => Number(id.slice(-12));
export const photoId = (number) => uuid(PHOTO, number);

export const alice = {id: uuid(USER, 1), name: 'Alice', email: 'alice@example.com', password: 'alice-password', key: 'alice-key', session: 'alice-session'};
export const bob = {id: uuid(USER, 2), name: 'Bob', email: 'bob@example.com', password: 'bob-password', key: 'bob-key', session: 'bob-session'};
/** Has a lot of people, most of them without a name. */
export const carol = {id: uuid(USER, 3), name: 'Carol', email: 'carol@example.com', password: 'carol-password', key: 'carol-key', session: 'carol-session'};
export const users = [alice, bob, carol];

const RATIOS = [1.5, 0.75, 1.333, 1.5, 1];
const PHOTOS_PER_DAY = [9, 6, 4, 2];
const VIDEO_RATIO = 1.778;
export const VIDEO_SECONDS = 8;

function monthsBefore(year, month, count) {
	return Array.from({length: count}, (_, i) => {
		const index = year * 12 + month - 1 - i;
		return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
	});
}

function takePhotos(owner, firstNumber, months) {
	const days = months.flatMap((month) => PHOTOS_PER_DAY.map((count, i) => ({date: `${month}-${['28', '21', '14', '07'][i]}`, count})));
	return days.flatMap(({date, count}) => Array.from({length: count}, (_, i) => ({date, hour: 20 - i}))).map(({date, hour}, i) => {
		const number = firstNumber + i;
		const isVideo = i % 25 === 24;
		return {
			id: photoId(number),
			number,
			owner,
			takenAt: `${date}T${String(hour).padStart(2, '0')}:00:00`,
			isVideo,
			ratio: isVideo ? VIDEO_RATIO : RATIOS[i % RATIOS.length],
			isArchived: false,
			isFavorite: false,
			addedAt: `${date}T23:00:00`,
		};
	});
}

// Three years for Alice, enough to scroll and jump through; two months for Bob and for Carol.
const alicePhotos = takePhotos(alice, 0, monthsBefore(2025, 12, 36));
const bobPhotos = takePhotos(bob, 5000, monthsBefore(2024, 6, 2));
const carolPhotos = takePhotos(carol, 7000, monthsBefore(2024, 6, 2));
export const photos = [...alicePhotos, ...bobPhotos, ...carolPhotos];

export const LISBON = {city: 'Lisbon', country: 'Portugal'};
export const KYOTO = {city: 'Kyoto', country: 'Japan'};
export const OSLO = {city: 'Oslo', country: 'Norway'};
const placeOf = (number) => [LISBON, KYOTO, OSLO][Math.floor(number / 40)] ?? null;
for (const photo of alicePhotos) photo.place = placeOf(photo.number);

// Must never show up outside its album.
export const ARCHIVED = 5;
photos[ARCHIVED].isArchived = true;
// Months apart, one of them archived.
export const FAVORITES = [ARCHIVED, 9, 10, 130, 131, 420];
for (const number of FAVORITES) photos[number].isFavorite = true;
// An old photo, imported after all the others.
export const JUST_ADDED = 600;
photos[JUST_ADDED].addedAt = '2025-12-30T10:00:00';

export const people = [
	{id: uuid(PERSON, 1), name: 'Zoe', isHidden: false, every: 3},
	{id: uuid(PERSON, 2), name: 'Max', isHidden: false, every: 7},
	{id: uuid(PERSON, 3), name: 'Stranger', isHidden: true, every: 50},
	{id: uuid(PERSON, 4), name: '', isHidden: false, every: 60},
	...Array.from({length: 650}, (_, i) => ({id: uuid(PERSON, 1000 + i), name: i < 20 ? `Guest ${i + 1}` : '', isHidden: false, owner: carol, every: 20})),
].map(({every, owner = alice, ...person}) => ({...person, owner, photos: photos.filter((photo) => photo.owner === owner && photo.number % every === 1)}));

const range = (first, count) => photos.slice(first, first + count);
export const albums = [
	{name: 'Autumn walk', photos: range(60, 12)},
	{name: 'Concert', photos: range(23, 3)}, // photo, video, photo
	{name: 'Family reunion', owner: bob, sharedWith: [alice], photos: [...range(20, 3), ...bobPhotos.slice(0, 5)]},
	{name: 'Garden', photos: range(1, 9)}, // holds the archived photo
	{name: 'Harbour', photos: range(200, 40)},
	{name: 'Lighthouse', photos: range(300, 8)},
	{name: 'Mountains', photos: range(400, 30)},
	{name: 'Night train', photos: range(500, 5)},
].map((album, i) => ({owner: alice, sharedWith: [], ...album, id: uuid(ALBUM, i + 1), photos: album.photos.slice().sort((a, b) => (a.takenAt < b.takenAt ? 1 : -1))}));

// What the smart search knows, the best match first: in no order of date. A real server finds something for any text,
// this one nothing for any other.
const byMatch = (found) => found.sort((a, b) => ((a.number * 37) % 101) - ((b.number * 37) % 101));
export const SEARCHES = {
	beach: byMatch(alicePhotos.filter(({number}) => number % 10 === ARCHIVED)),
	'family meal': byMatch(alicePhotos.filter(({number}) => number % 40 === 8)),
};

// The service that compares photos with a description: 'on', 'off' in the settings of the server, or 'down'.
export const recognition = {state: 'on'};

// Whose photos each user also sees among their own.
export const partners = new Map();

const lists = [photos, ...albums.map((album) => album.photos), ...people.map((person) => person.photos), ...Object.values(SEARCHES)];
const atFirst = lists.map((list) => list.slice());
const placesAtFirst = new Map();
const hidden = [];
const named = [];
const FIRST_NEW_NUMBER = 9000;
let newNumber = FIRST_NEW_NUMBER;

/** What happens on the server while the app is open. */
export const changes = {
	/** A new photo of Alice, taken at "2025-12-28T21:00:00", in these albums and of these people. Answers its number. */
	add(takenAt, ...collections) {
		const number = newNumber++;
		const photo = {id: photoId(number), number, owner: alice, takenAt, isVideo: false, ratio: RATIOS[0], isArchived: false, isFavorite: false, addedAt: takenAt, place: null};
		for (const list of [photos, ...collections.map((collection) => collection.photos)]) {
			const index = list.findIndex((other) => other.takenAt < takenAt);
			list.splice(index < 0 ? list.length : index, 0, photo);
		}
		return number;
	},
	remove(...numbers) {
		for (const list of lists) list.splice(0, list.length, ...list.filter(({number}) => !numbers.includes(number)));
	},
	/** Photos turn out to be of this place. */
	place(place, ...numbers) {
		for (const number of numbers) placesAtFirst.set(photos[number], photos[number].place);
		for (const number of numbers) photos[number].place = place;
	},
	/** The order its owner gives to an album: 'desc', the latest first, unless told otherwise. */
	sort(name, order) {
		albums.find((album) => album.name === name).order = order;
	},
	/** Hides someone, as from the web client. */
	hide(name) {
		const person = people.find((candidate) => candidate.name === name);
		person.isHidden = true;
		hidden.push(person);
	},
	/** Gives a name to everyone in the photos of `owner`. */
	nameEveryone(owner) {
		people.filter((person) => person.owner === owner).forEach((person, i) => {
			if (person.name) return;
			person.name = `Guest ${i + 1}`;
			named.push(person);
		});
	},
	/** `owner` shares every photo with `user`, as a partner. */
	sharePhotos(owner, user) {
		partners.set(user, owner);
	},
	setRecognition(state) {
		recognition.state = state;
	},
	undo() {
		recognition.state = 'on';
		for (const album of albums) delete album.order;
		partners.clear();
		for (const person of hidden.splice(0)) person.isHidden = false;
		for (const person of named.splice(0)) person.name = '';
		placesAtFirst.forEach((place, photo) => (photo.place = place));
		placesAtFirst.clear();
		lists.forEach((list, i) => list.splice(0, list.length, ...atFirst[i]));
		newNumber = FIRST_NEW_NUMBER;
	},
};
