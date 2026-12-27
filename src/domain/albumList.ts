import type {Album} from './types';

export type AlbumSort = 'latest' | 'name' | 'added';

export const ALBUM_SORTS: readonly AlbumSort[] = ['latest', 'name', 'added'];

/** A run of consecutive albums sharing an initial (name order) or a year (date orders). */
export interface AlbumSection {
	label: string;
	/** Index of the run's first album in the sorted list. */
	startIndex: number;
}

const OTHER_INITIALS = '#';
const UNDATED = '–';
// Created on the first sort, not when the app starts.
let nameCollator: Intl.Collator | undefined;

// Letters that Unicode doesn't take apart, though names are sorted as if they had no stroke.
const STROKED: Readonly<Record<string, string>> = {ł: 'l', ø: 'o', đ: 'd'};

// Case- and accent-insensitive: "noel" finds "Noël 2016", "lodz" finds "Łódź".
export function fold(text: string): string {
	return text
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/[łøđ]/g, (letter) => STROKED[letter]!);
}

/** Albums whose name holds every word of the query, in any order. Keeps the order of the list. */
export function filterAlbums(albums: Album[], query: string): Album[] {
	const words = fold(query).split(/\s+/).filter(Boolean);
	if (!words.length) return albums;
	return albums.filter((album) => {
		const name = fold(album.albumName);
		return words.every((word) => name.includes(word));
	});
}

const byName = (a: Album, b: Album) => {
	nameCollator ??= new Intl.Collator('en', {numeric: true, sensitivity: 'base'});
	return nameCollator.compare(a.albumName, b.albumName);
};
// ISO timestamps order as strings; an album without the date goes last.
const byDateDesc = (dateOf: (album: Album) => string) => (a: Album, b: Album) => {
	const dateA = dateOf(a);
	const dateB = dateOf(b);
	if (dateA === dateB) return byName(a, b);
	return dateA < dateB ? 1 : -1;
};

const COMPARATORS: Record<AlbumSort, (a: Album, b: Album) => number> = {
	latest: byDateDesc((album) => album.endDate ?? ''),
	name: byName,
	added: byDateDesc((album) => album.createdAt),
};

export function sortAlbums(albums: Album[], sort: AlbumSort): Album[] {
	return albums.slice().sort(COMPARATORS[sort]);
}

function sectionLabel(album: Album, sort: AlbumSort): string {
	if (sort === 'name') {
		const name = fold(album.albumName).trim();
		const initial = name ? String.fromCodePoint(name.codePointAt(0)!).toUpperCase() : '';
		// Digits, symbols and scripts without letter case share one label.
		return initial && initial !== initial.toLowerCase() ? initial : OTHER_INITIALS;
	}
	const date = sort === 'latest' ? album.endDate : album.createdAt;
	return date ? date.slice(0, 4) : UNDATED;
}

export function albumSections(sortedAlbums: Album[], sort: AlbumSort): AlbumSection[] {
	const sections: AlbumSection[] = [];
	sortedAlbums.forEach((album, index) => {
		const label = sectionLabel(album, sort);
		if (sections[sections.length - 1]?.label !== label) sections.push({label, startIndex: index});
	});
	return sections;
}

// Two rows of albums fit on a screen: a shorter list is in view without any help.
const MIN_ALBUMS_TO_INDEX = 16;
const MIN_SECTIONS_TO_INDEX = 3;

/** Whether jumping between its sections helps with this list: it runs past the screen and has several. */
export function isWorthIndexing(sortedAlbums: Album[], sections: AlbumSection[]): boolean {
	return sortedAlbums.length >= MIN_ALBUMS_TO_INDEX && sections.length >= MIN_SECTIONS_TO_INDEX;
}

/** Whether any of the orders gives this library sections worth jumping between. */
export function hasOrderWorthIndexing(albums: Album[]): boolean {
	return ALBUM_SORTS.some((sort) => {
		const sorted = sortAlbums(albums, sort);
		return isWorthIndexing(sorted, albumSections(sorted, sort));
	});
}

/** Index of the section holding the album at `albumIndex` of the sorted list. */
export function sectionIndexAt(sections: AlbumSection[], albumIndex: number): number {
	let sectionIndex = 0;
	while (sectionIndex + 1 < sections.length && sections[sectionIndex + 1]!.startIndex <= albumIndex) sectionIndex++;
	return sectionIndex;
}
