import React, {useCallback, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {flushSync} from 'react-dom';
import Spotlight, {getDirection} from '@enact/spotlight';
import {spotlightDefaultClass} from '@enact/spotlight/SpotlightContainerDecorator';
import ri from '@enact/ui/resolution';
import {ErrorRetry} from '../../components/ErrorRetry';
import {BackButton} from '../../components/HeaderButton/HeaderButton';
import {PersonCard} from '../../components/PersonCard/PersonCard';
import {QueryStateView} from '../../components/QueryStateView';
import type {Person} from '../../domain/types';
import {useFocusOnVisit} from '../../hooks/useFocusOnVisit';
import {useAllPeople} from '../../hooks/usePeople';
import {useSpotlightId} from '../../hooks/useSpotlightId';
import {useWebOSKeys} from '../../hooks/useWebOSKeys';
import {useT} from '../../i18n';
import type {DetailView, PageProps} from '../../types/navigation';
import {presentError} from '../../utils/presentError';
import {createSpotlightContainer, focusIfLost, forceFocus} from '../../utils/spotlight';
import {layoutPeople, namedFirst, neighbour, rowIndexOf, type PeopleRow} from './peopleRows';
import css from './PeoplePage.module.less';

// 4K-space px, those of PersonCard and of the mockup.
const FIRST_ROW_TOP = 232;
const NAMED_PITCH = 444;
const UNNAMED_PITCH = 360;
const UNNAMED_HEADING = 208;
// Room kept around the row in focus.
const SCROLL_MARGIN = 80;
const BOTTOM = 32;

const NO_PEOPLE: Person[] = [];
const ScrollContainer = createSpotlightContainer({enterTo: 'last-focused', overflow: true});
const cardSpotlightId = ({id}: {id: string}): string => `people-${id}`;

interface RowProps extends Omit<PeopleRow, 'height'> {
	people: Person[];
	onSelect: (person: Person) => void;
}

const Row: React.FC<RowProps> = React.memo(({people, start, end, top, onSelect}) => (
	<div className={css.row} style={{transform: `translate3d(0, ${top}px, 0)`}}>
		{people.slice(start, end).map((person, column) => (
			<PersonCard
				key={person.id}
				person={person}
				spotlightId={cardSpotlightId(person)}
				onSelect={onSelect}
				className={start + column === 0 ? `${css.card} ${spotlightDefaultClass}` : css.card}
			/>
		))}
	</div>
));

Row.displayName = 'Row';

/**
 * Everyone Immich has found, those with a name first. There can be thousands: only the rows around the screen are
 * mounted, and the one in focus, wherever the page has been scrolled to.
 */
const PeoplePage: React.FC<PageProps & {onOpenDetail: (detail: DetailView) => void}> = ({onBack, onOpenDetail}) => {
	const t = useT();
	useWebOSKeys({onBack});
	const {data = NO_PEOPLE, isLoading, error, retry} = useAllPeople();
	const people = useMemo(() => namedFirst(data), [data]);
	const {rows, unnamedTop, height} = useMemo(
		() => layoutPeople(people, {top: ri.scale(FIRST_ROW_TOP), namedPitch: ri.scale(NAMED_PITCH), unnamedPitch: ri.scale(UNNAMED_PITCH), unnamedHeading: ri.scale(UNNAMED_HEADING)}),
		[people]
	);
	const backSpotlightId = useSpotlightId('people-back');
	const scrollRef = useRef<HTMLDivElement>(null);
	const [scrollTop, setScrollTop] = useState(0);
	const [focused, setFocused] = useState<{id: string; index: number} | null>(null);

	const screen = window.innerHeight;
	const focusedIndex = focused ? people.findIndex(({id}) => id === focused.id) : -1;
	// Not where the page leads, which is the arrow if it has had the focus meanwhile. After a new try to get the rest of
	// the list, back to the person who had it.
	const entry = people[Math.max(focusedIndex, 0)];
	useFocusOnVisit(!!entry && !error, entry && cardSpotlightId(entry));
	const focusedRow = rowIndexOf(rows, focusedIndex);
	const mountedRows = rows.filter((row, index) => (row.top + row.height > scrollTop - screen && row.top < scrollTop + 2 * screen) || (focusedIndex >= 0 && index === focusedRow));

	// Rendering in the event keeps the rows in step with the scroll: React may put its update off by hundreds of
	// milliseconds on a TV, and an arrow held down would run out of rows.
	const handleScroll = useCallback(() => {
		const node = scrollRef.current;
		if (node) flushSync(() => setScrollTop(node.scrollTop));
	}, []);

	const showRow = useCallback(
		(index: number) => {
			const node = scrollRef.current;
			const row = rows[index];
			// Under the pointer, the page would leave with what is being aimed at.
			if (!node || !row || Spotlight.getPointerMode()) return;
			const margin = ri.scale(SCROLL_MARGIN);
			const top = index === 0 ? 0 : row.top - margin;
			// Under the last one, there is the rest of the page.
			const bottom = index === rows.length - 1 ? node.scrollHeight : row.top + row.height;
			if (top < node.scrollTop) node.scrollTop = top;
			else if (bottom > node.scrollTop + node.clientHeight) node.scrollTop = bottom - node.clientHeight;
		},
		[rows]
	);

	const handleFocus = useCallback(
		(event: React.FocusEvent<HTMLElement>) => {
			const spotlightId = event.target.getAttribute('data-spotlight-id');
			const index = people.findIndex((person) => cardSpotlightId(person) === spotlightId);
			if (index < 0) return;
			setFocused({id: people[index]!.id, index});
			showRow(rowIndexOf(rows, index));
		},
		[people, rows, showRow]
	);

	const handleKeyDown = useCallback(
		(event: React.KeyboardEvent<HTMLElement>) => {
			const direction = getDirection(event.keyCode) as 'left' | 'right' | 'up' | 'down' | false;
			const spotlightId = event.target instanceof Element && event.target.getAttribute('data-spotlight-id');
			const index = people.findIndex((person) => cardSpotlightId(person) === spotlightId);
			if (!direction || index < 0) return;
			const next = neighbour(rows, index, direction);
			if (next !== null) forceFocus(cardSpotlightId(people[next]!));
			else if (direction === 'left' || (direction === 'down' && error)) return;
			else if (direction === 'up') forceFocus(backSpotlightId);
			event.preventDefault();
			event.stopPropagation();
		},
		[people, rows, error, backSpotlightId]
	);

	// The server names, merges or hides people while the page is open. The focus follows its person, whose card is another
	// one if it has changed rows; whoever comes in the place of one who has gone takes it.
	useLayoutEffect(() => {
		if (!focused) return;
		if (focusedIndex >= 0) {
			focusIfLost(cardSpotlightId(focused));
			if (document.activeElement?.getAttribute('data-spotlight-id') === cardSpotlightId(focused)) showRow(focusedRow);
		} else {
			const heir = people[Math.min(focused.index, people.length - 1)];
			if (heir) focusIfLost(cardSpotlightId(heir));
		}
	}, [focused, focusedIndex, focusedRow, people, showRow]);

	const openPerson = useCallback((person: Person) => onOpenDetail({kind: 'person', person}), [onOpenDetail]);

	return (
		<ScrollContainer className={css.page} onFocus={handleFocus} onKeyDown={handleKeyDown}>
			<div ref={scrollRef} className={css.scroller} onScroll={handleScroll}>
				<div className={css.header}>
					<BackButton onClick={onBack} spotlightId={backSpotlightId} />
					<h1 className={css.title}>{t('people')}</h1>
				</div>
				<QueryStateView
					isLoading={isLoading}
					error={error}
					isEmpty={!people.length}
					onRetry={retry}
					loadingText={t('peopleLoading')}
					emptyText={t('peopleNone')}
				>
					<div style={{height: height + ri.scale(BOTTOM)}}>
						{unnamedTop !== null && (
							<div className={css.unnamed} style={{top: unnamedTop}}>
								<h2 className={css.heading}>{t('personUnnamed')}</h2>
								<div className={css.hint}>{t('personUnnamedHint')}</div>
							</div>
						)}
						{mountedRows.map(({start, end, top}) => (
							<Row key={start} people={people} start={start} end={end} top={top} onSelect={openPerson} />
						))}
					</div>
					{!!error && (
						<div className={css.rest}>
							<ErrorRetry message={presentError(error)} onRetry={retry} />
						</div>
					)}
				</QueryStateView>
			</div>
		</ScrollContainer>
	);
};

export default PeoplePage;
