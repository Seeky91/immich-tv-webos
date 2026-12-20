import {useCallback, useMemo, useRef, useState} from 'react';
import type React from 'react';
import ri from '@enact/ui/resolution';
import {albumCardSpotlightId} from '../components/AlbumCard';
import {offsetInCollection, type CollectionScrollTo} from '../components/CollectionGrid/CollectionGrid';
import {SECTION_RAIL_SPOTLIGHT_ID} from '../components/SectionRail/SectionRail';
import {albumSections, hasOrderWorthIndexing, isWorthIndexing, sectionIndexAt, type AlbumSort} from '../domain/albumList';
import type {Album} from '../domain/types';
import {forceFocus} from '../utils/spotlight';
import {createValueStore} from '../utils/valueStore';

// Room above a section's first row for the focus ring and scale of its cards (4K-space px).
const JUMP_TOP_MARGIN_PX = 96;

interface ScrollStop {
	scrollTop: number;
	reachedEdgeInfo?: {bottom?: boolean};
}

const cardElement = (album: Album): Element | null => document.querySelector(`[data-spotlight-id="${albumCardSpotlightId(album.id)}"]`);

// Offset of the card's vertical middle in the scrolling page.
function cardMiddle(album: Album): number | null {
	const card = cardElement(album);
	const top = card && offsetInCollection(card);
	return card && top != null ? top + card.getBoundingClientRect().height / 2 : null;
}

// Cards follow the list's order down the page, so their offsets can be bisected.
function firstAlbumBelow(albums: Album[], offset: number): number {
	let low = 0;
	let high = albums.length - 1;
	while (low < high) {
		const middle = (low + high) >> 1;
		if ((cardMiddle(albums[middle]!) ?? 0) > offset) high = middle;
		else low = middle + 1;
	}
	return low;
}

/**
 * Sections of the album list on screen (`albums`: filtered and sorted) and everything the jump
 * rail needs: which section the user is in (from focus, or from the scroll position when the list
 * is scrolled without it), and the moves the rail asks for. `library` is the whole, unfiltered list.
 */
export function useAlbumSections(albums: Album[], sort: AlbumSort, library: Album[]) {
	const sections = useMemo(() => albumSections(albums, sort), [albums, sort]);
	const labels = useMemo(() => sections.map((section) => section.label), [sections]);
	const albumIndexBySpotlightId = useMemo(() => new Map(albums.map((album, index) => [albumCardSpotlightId(album.id), index] as const)), [albums]);
	const hasRail = isWorthIndexing(albums, sections);
	// A library that gets the rail keeps its column when a filter or an order leaves nothing to
	// jump between: the cards do not change size under the user.
	const reservesRail = useMemo(() => hasOrderWorthIndexing(library), [library]);

	// It changes on about every row while the list scrolls: in a store, so that only the rail
	// follows it and the cards are left alone (TV hardware).
	const [activeSection] = useState(() => createValueStore(0));
	// The section the focused rail points at, or null while the rail is not focused.
	const [railTarget, setRailTarget] = useState<number | null>(null);
	const scrollToRef = useRef<CollectionScrollTo | null>(null);

	const captureScrollTo = useCallback((scrollTo: CollectionScrollTo) => {
		scrollToRef.current = scrollTo;
	}, []);

	const showFromStart = useCallback(() => {
		scrollToRef.current?.({position: {y: 0}, animate: false});
		activeSection.set(0);
	}, [activeSection]);

	const handleFocus = useCallback(
		(event: React.FocusEvent<HTMLElement>) => {
			const albumIndex = albumIndexBySpotlightId.get(event.target.getAttribute('data-spotlight-id') ?? '');
			if (albumIndex !== undefined) activeSection.set(sectionIndexAt(sections, albumIndex));
		},
		[activeSection, albumIndexBySpotlightId, sections]
	);

	const handleScrollStop = useCallback(
		({scrollTop, reachedEdgeInfo}: ScrollStop) => {
			if (!hasRail) return;
			const focusedSpotlightId = document.activeElement?.getAttribute('data-spotlight-id') ?? '';
			// The rail drives this scroll and has already set its section.
			if (focusedSpotlightId === SECTION_RAIL_SPOTLIGHT_ID) return;
			// A focused card on screen says where the user is better than the top of the page does.
			const focusedIndex = albumIndexBySpotlightId.get(focusedSpotlightId);
			if (focusedIndex !== undefined) {
				const middle = cardMiddle(albums[focusedIndex]!);
				if (middle != null && middle > scrollTop && middle < scrollTop + window.innerHeight) return;
			}
			// Scrolled with the wheel or the pointer: follow the first row still on screen, or the
			// end of the list once it is reached (its last sections may never get to the top).
			activeSection.set(reachedEdgeInfo?.bottom ? sections.length - 1 : sectionIndexAt(sections, firstAlbumBelow(albums, scrollTop)));
		},
		[activeSection, albumIndexBySpotlightId, albums, hasRail, sections]
	);

	const firstAlbumOf = useCallback((sectionIndex: number): Album | undefined => albums[sections[sectionIndex]?.startIndex ?? -1], [albums, sections]);

	const jumpTo = useCallback(
		(sectionIndex: number) => {
			activeSection.set(sectionIndex);
			// A pointer click on a label jumps without focusing the rail: nothing to point at then.
			setRailTarget((current) => (current === null ? null : sectionIndex));
			const album = firstAlbumOf(sectionIndex);
			const card = album && cardElement(album);
			const top = card && offsetInCollection(card);
			if (top == null) return;
			const y = sectionIndex === 0 ? 0 : Math.max(0, top - ri.scale(JUMP_TOP_MARGIN_PX));
			scrollToRef.current?.({position: {y}, animate: false});
		},
		[activeSection, firstAlbumOf]
	);

	const leaveRail = useCallback(
		(sectionIndex: number) => {
			const album = firstAlbumOf(sectionIndex);
			if (album) forceFocus(albumCardSpotlightId(album.id));
		},
		[firstAlbumOf]
	);

	const handleRailFocusChange = useCallback(
		(isFocused: boolean) => setRailTarget(isFocused ? Math.min(activeSection.get(), Math.max(0, sections.length - 1)) : null),
		[activeSection, sections.length]
	);

	return {
		labels,
		hasRail,
		reservesRail,
		activeSection,
		// While the rail has focus no card does: the album it would hand focus to.
		railTargetId: hasRail && railTarget !== null ? firstAlbumOf(railTarget)?.id : undefined,
		captureScrollTo,
		showFromStart,
		handleFocus,
		handleScrollStop,
		jumpTo,
		leaveRail,
		handleRailFocusChange,
	};
}
