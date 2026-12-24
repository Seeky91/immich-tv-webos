import React, {useCallback, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {flushSync} from 'react-dom';
import {getDirection} from '@enact/spotlight';
import ri from '@enact/ui/resolution';
import {Face} from '../../components/Face/Face';
import {Glyph} from '../../components/Glyph/Glyph';
import {formatNumber, useT} from '../../i18n';
import {createSpotlightContainer, forceFocus, SpottableDiv} from '../../utils/spotlight';
import type {FilterOption} from './filters';
import css from './OptionList.module.less';

// 4K-space px. Must match OptionList.module.less.
const HEIGHT = 1360;
const TOP = 32;
const ROW_PITCH = 136;
const FACE_PITCH = 368;
const FACE_WIDTH = 331;
const FACES_IN_A_ROW = 5;
const FADE = 168;
// Rows mounted beyond those on screen, each way.
const ROWS_AROUND = 2;

const ScrollContainer = createSpotlightContainer({enterTo: 'last-focused', overflow: true});

export const optionSpotlightId = (listId: string, index: number): string => `${listId}-${index}`;

type Direction = 'left' | 'right' | 'up' | 'down';

interface RowProps {
	listId: string;
	index: number;
	option: FilterOption;
	isMarked: boolean;
	isFace: boolean;
	onChoose: (option: FilterOption) => void;
}

const Row: React.FC<RowProps> = React.memo(({listId, index, option, isMarked, isFace, onChoose}) => {
	const t = useT();
	const choose = useCallback(() => onChoose(option), [onChoose, option]);
	const {label, count, filter} = option;
	const style = isFace
		? {top: ri.scale(TOP + Math.floor(index / FACES_IN_A_ROW) * FACE_PITCH), left: ri.scale(TOP + (index % FACES_IN_A_ROW) * FACE_WIDTH)}
		: {top: ri.scale(TOP + index * ROW_PITCH)};
	return (
		<SpottableDiv
			className={[isFace ? css.cell : css.row, isMarked && css.marked].filter(Boolean).join(' ')}
			style={style}
			role="option"
			aria-selected={isMarked}
			aria-label={label || t('personUnnamed')}
			data-option={index}
			onClick={choose}
			spotlightId={optionSpotlightId(listId, index)}
		>
			{isFace && <div className={css.face}>{filter?.kind === 'person' ? <Face personId={filter.person.id} /> : <Glyph name="profile" size={112} />}</div>}
			<span className={css.label}>{label}</span>
			{count !== undefined && <span className={css.count}>{formatNumber(count)}</span>}
		</SpottableDiv>
	);
});

Row.displayName = 'Row';

interface OptionListProps {
	id: string;
	label: string;
	options: readonly FilterOption[];
	/** The one in view from the start. */
	startIndex: number;
	markedKey: string | undefined;
	/** The portraits of people, in rows, rather than one text below the other. */
	areFaces?: boolean;
	onFocusOption?: (index: number) => void;
	onChoose: (option: FilterOption) => void;
	/** An arrow that leaves the list sideways: whether something took it. */
	onLeave?: (direction: 'left' | 'right') => boolean;
}

/**
 * A list as long as it takes, of which only the rows on screen are mounted. It moves the focus itself: Spotlight does not
 * see the rows that are not there yet.
 */
export const OptionList: React.FC<OptionListProps> = ({id, label, options, startIndex, markedKey, areFaces = false, onFocusOption, onChoose, onLeave}) => {
	const measures = useMemo(() => measure(options.length, areFaces), [options.length, areFaces]);
	const {columns, pitch, contentHeight, height} = measures;

	const scrollRef = useRef<HTMLDivElement>(null);
	const [scrollTop, setScrollTop] = useState(() => scrollTopFor(startIndex, 0, measures));
	useLayoutEffect(() => {
		if (scrollRef.current) scrollRef.current.scrollTop = scrollTop;
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);
	// In the event, for the rows to keep up with an arrow held down (see PeoplePage).
	const handleScroll = useCallback(() => {
		const node = scrollRef.current;
		if (node) flushSync(() => setScrollTop(node.scrollTop));
	}, []);

	const handleFocus = useCallback(
		(event: React.FocusEvent) => {
			const index = indexOf(event.target);
			if (index >= 0) onFocusOption?.(index);
		},
		[onFocusOption]
	);

	const handleKeyDown = useCallback(
		(event: React.KeyboardEvent) => {
			const node = scrollRef.current;
			const direction = getDirection(event.keyCode) as Direction | false;
			const index = indexOf(event.target);
			if (!node || !direction || index < 0) return;
			const next = neighbour(index, direction, options.length, columns);
			if (next !== null) {
				node.scrollTop = scrollTopFor(next, node.scrollTop, measures);
				handleScroll();
				forceFocus(optionSpotlightId(id, next));
			} else if ((direction === 'left' || direction === 'right') && onLeave && !onLeave(direction)) {
				return;
			}
			event.preventDefault();
			event.stopPropagation();
		},
		[id, options.length, columns, measures, handleScroll, onLeave]
	);

	const firstRow = Math.max(0, Math.floor(scrollTop / pitch) - ROWS_AROUND);
	const endRow = Math.ceil((scrollTop + height) / pitch) + ROWS_AROUND;
	const first = firstRow * columns;
	return (
		<ScrollContainer className={areFaces ? css.faces : css.list} role="listbox" aria-label={label} onFocus={handleFocus} onKeyDown={handleKeyDown} style={{height}}>
			<div ref={scrollRef} className={css.scroller} onScroll={handleScroll}>
				<div style={{height: contentHeight}}>
					{options.slice(first, endRow * columns).map((option, offset) => (
						<Row key={option.key} listId={id} index={first + offset} option={option} isMarked={option.key === markedKey} isFace={areFaces} onChoose={onChoose} />
					))}
				</div>
			</div>
			{scrollTop + height < contentHeight - 1 && <div className={css.fade} />}
		</ScrollContainer>
	);
};

OptionList.displayName = 'OptionList';

const indexOf = (target: EventTarget): number => Number((target as Element).getAttribute('data-option') ?? -1);

interface Measures {
	columns: number;
	rows: number;
	/** From one row to the next, in CSS px as the others. */
	pitch: number;
	contentHeight: number;
	/** What shows of it. */
	height: number;
}

function measure(count: number, areFaces: boolean): Measures {
	const columns = areFaces ? FACES_IN_A_ROW : 1;
	const rows = Math.ceil(count / columns);
	const pitch = ri.scale(areFaces ? FACE_PITCH : ROW_PITCH);
	const contentHeight = 2 * ri.scale(TOP) + rows * pitch;
	return {columns, rows, pitch, contentHeight, height: Math.min(ri.scale(HEIGHT), contentHeight)};
}

/** How far to scroll, from where the list is, for a row to be clear of the edges and of the shade that says there is more below. */
function scrollTopFor(index: number, from: number, {columns, rows, pitch, contentHeight, height}: Measures): number {
	const row = Math.floor(index / columns);
	const top = row * pitch;
	const bottom = row === rows - 1 ? contentHeight : ri.scale(TOP) + top + pitch + ri.scale(FADE);
	return Math.min(contentHeight - height, Math.max(Math.min(from, top), bottom - height));
}

/** Down from above an incomplete last row leads to its last option. Null: an edge of the list. */
export function neighbour(index: number, direction: Direction, count: number, columns: number): number | null {
	const column = index % columns;
	switch (direction) {
		case 'left':
			return column > 0 ? index - 1 : null;
		case 'right':
			return column < columns - 1 && index + 1 < count ? index + 1 : null;
		case 'up':
			return index >= columns ? index - columns : null;
		case 'down':
			return index - column + columns < count ? Math.min(index + columns, count - 1) : null;
	}
}
