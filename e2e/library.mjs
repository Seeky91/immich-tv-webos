// The photo library the fake server holds. Everything in it is invented, and it is the same at every run.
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
export const users = [alice, bob];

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
		};
	});
}

// Three years for Alice, enough to scroll and jump through; two months for Bob.
const alicePhotos = takePhotos(alice, 0, monthsBefore(2025, 12, 36));
const bobPhotos = takePhotos(bob, 5000, monthsBefore(2024, 6, 2));
export const photos = [...alicePhotos, ...bobPhotos];

export const LISBON = {city: 'Lisbon', country: 'Portugal'};
export const KYOTO = {city: 'Kyoto', country: 'Japan'};
export const OSLO = {city: 'Oslo', country: 'Norway'};
const placeOf = (number) => [LISBON, KYOTO, OSLO][Math.floor(number / 40)] ?? null;
for (const photo of alicePhotos) photo.place = placeOf(photo.number);

// Must never show up outside its album.
export const ARCHIVED = 5;
photos[ARCHIVED].isArchived = true;

export const people = [
	{id: uuid(PERSON, 1), name: 'Zoe', isHidden: false, every: 3},
	{id: uuid(PERSON, 2), name: 'Max', isHidden: false, every: 7},
	{id: uuid(PERSON, 3), name: 'Stranger', isHidden: true, every: 50},
].map(({every, ...person}) => ({...person, owner: alice, photos: alicePhotos.filter(({number}) => number % every === 1)}));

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

// What the smart search knows: any other text finds nothing.
export const SEARCHES = {beach: alicePhotos.filter(({number}) => number % 10 === ARCHIVED)};
