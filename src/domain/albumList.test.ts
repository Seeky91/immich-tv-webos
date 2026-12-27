import {albumSections, filterAlbums, hasOrderWorthIndexing, isWorthIndexing, sectionIndexAt, sortAlbums} from './albumList';
import type {Album} from './types';

const album = (albumName: string, dates: Partial<Pick<Album, 'createdAt' | 'endDate'>> = {}): Album => ({
	id: albumName,
	albumName,
	description: '',
	albumThumbnailAssetId: null,
	assetCount: 1,
	createdAt: '2020-01-01T00:00:00.000Z',
	...dates,
});
const names = (albums: Album[]) => albums.map((item) => item.albumName);

describe('filterAlbums', () => {
	const albums = [album('Noël 2016'), album('Noël 2012'), album('Nouvel an 2016'), album('Italie 2015')];

	test('ignores case and accents', () => {
		expect(names(filterAlbums(albums, 'noel'))).toEqual(['Noël 2016', 'Noël 2012']);
		expect(names(filterAlbums(albums, 'NOËL'))).toEqual(['Noël 2016', 'Noël 2012']);
	});

	test('ignores the stroke of a letter', () => {
		const stroked = [album('Łódź 2024'), album('Tromsø'), album('Đà Nẵng')];
		expect(['lodz', 'ŁÓDŹ', 'tromso', 'da nang'].map((query) => names(filterAlbums(stroked, query)))).toEqual([['Łódź 2024'], ['Łódź 2024'], ['Tromsø'], ['Đà Nẵng']]);
	});

	test('needs every word of the query, in any order', () => {
		expect(names(filterAlbums(albums, '2016 no'))).toEqual(['Noël 2016', 'Nouvel an 2016']);
		expect(filterAlbums(albums, 'noel 2015')).toEqual([]);
	});

	test('keeps the whole list for a blank query', () => {
		expect(filterAlbums(albums, '  ')).toBe(albums);
	});
});

describe('sortAlbums', () => {
	test('puts the albums with the latest photos first, and the empty ones last', () => {
		const albums = [
			album('Old', {endDate: '2004-12-31T00:00:00.000Z'}),
			album('Empty'),
			album('Recent', {endDate: '2026-07-26T00:00:00.000Z'}),
		];
		expect(names(sortAlbums(albums, 'latest'))).toEqual(['Recent', 'Old', 'Empty']);
	});

	test('orders names the way a person would: accents, case and numbers', () => {
		const albums = [album('Ferrière 2006'), album('Noël 10'), album('été 2005'), album('Noël 2'), album('2004'), album('Enzo')];
		expect(names(sortAlbums(albums, 'name'))).toEqual(['2004', 'Enzo', 'été 2005', 'Ferrière 2006', 'Noël 2', 'Noël 10']);
	});

	test('puts the albums created last first', () => {
		const albums = [album('First', {createdAt: '2025-12-25T20:00:00.000Z'}), album('Second', {createdAt: '2026-07-28T12:00:00.000Z'})];
		expect(names(sortAlbums(albums, 'added'))).toEqual(['Second', 'First']);
	});

	test('breaks date ties by name and leaves its input alone', () => {
		const albums = [album('B', {endDate: '2016-08-30T00:00:00.000Z'}), album('A', {endDate: '2016-08-30T00:00:00.000Z'})];
		expect(names(sortAlbums(albums, 'latest'))).toEqual(['A', 'B']);
		expect(names(albums)).toEqual(['B', 'A']);
	});
});

describe('albumSections', () => {
	test('groups names by initial, accents folded, with one label for everything else', () => {
		const sorted = sortAlbums([album('Été 2005'), album('Enzo'), album('2004'), album('Ferrière'), album('…et après'), album('東京')], 'name');
		expect(albumSections(sorted, 'name').map((section) => [section.label, sorted[section.startIndex]!.albumName])).toEqual([
			['#', '…et après'],
			['E', 'Enzo'],
			['F', 'Ferrière'],
			['#', '東京'],
		]);
	});

	test('has each letter once, with or without a stroke', () => {
		const sorted = sortAlbums(['Lublin', 'Łódź', 'Las', 'Oslo', 'Ørsted', 'Opole'].map((name) => album(name)), 'name');
		expect(albumSections(sorted, 'name').map((section) => section.label)).toEqual(['L', 'O']);
	});

	test('groups the date orders by year, with a label for albums without a date', () => {
		const sorted = sortAlbums(
			[
				album('A', {endDate: '2026-07-26T00:00:00.000Z', createdAt: '2026-07-28T00:00:00.000Z'}),
				album('B', {endDate: '2026-01-02T00:00:00.000Z', createdAt: '2025-12-25T00:00:00.000Z'}),
				album('C', {endDate: '2016-08-30T00:00:00.000Z', createdAt: '2025-12-24T00:00:00.000Z'}),
				album('D', {createdAt: '2025-12-23T00:00:00.000Z'}),
			],
			'latest'
		);
		expect(albumSections(sorted, 'latest')).toEqual([
			{label: '2026', startIndex: 0},
			{label: '2016', startIndex: 2},
			{label: '–', startIndex: 3},
		]);
		expect(albumSections(sortAlbums(sorted, 'added'), 'added').map((section) => section.label)).toEqual(['2026', '2025']);
	});

	test('finds the section of any album of the list', () => {
		const sections = [
			{label: 'A', startIndex: 0},
			{label: 'B', startIndex: 3},
			{label: 'C', startIndex: 4},
		];
		expect([0, 2, 3, 4, 9].map((albumIndex) => sectionIndexAt(sections, albumIndex))).toEqual([0, 0, 1, 2, 2]);
		expect(sectionIndexAt([], 0)).toBe(0);
	});
});

describe('indexing', () => {
	const yearly = (count: number, years: number) =>
		Array.from({length: count}, (_, index) => album(`Trip ${index}`, {endDate: `${2026 - (index % years)}-06-01T00:00:00.000Z`}));
	const sectionsOf = (albums: Album[]) => albumSections(sortAlbums(albums, 'latest'), 'latest');

	test('is worth it for a list that runs past the screen and has several sections', () => {
		expect(isWorthIndexing(yearly(16, 3), sectionsOf(yearly(16, 3)))).toBe(true);
		expect(isWorthIndexing(yearly(15, 3), sectionsOf(yearly(15, 3)))).toBe(false);
		expect(isWorthIndexing(yearly(40, 2), sectionsOf(yearly(40, 2)))).toBe(false);
	});

	test('looks at every order of the library', () => {
		// One initial and one year of creation, but photos spread over several years.
		expect(hasOrderWorthIndexing(yearly(20, 4))).toBe(true);
		expect(hasOrderWorthIndexing(yearly(20, 1))).toBe(false);
	});
});
