import React, {useCallback, useState} from 'react';
import {SpottableDiv} from '../../utils/spotlight';
import {useStoreValue, type ValueStore} from '../../utils/valueStore';
import css from './SectionRail.module.less';

export const SECTION_RAIL_SPOTLIGHT_ID = 'section-rail';

interface SectionRailProps {
	ariaLabel: string;
	labels: string[];
	activeIndex: number;
	/** Fires on every step while the rail has focus: the list follows the selection. */
	onJump: (index: number) => void;
	/** Left or OK: hand focus back to the list, on the selected section. */
	onExit: (index: number) => void;
	onFocusChange?: (isFocused: boolean) => void;
}

// Past this count the labels would overprint: only every nth one shows, plus the active one.
const MAX_LABELS = 30;

/**
 * Index of a list's sections (initials, years) on its right edge, the counterpart of the
 * timeline's date scrubber. Up and Down move through the sections, Left or OK leaves the rail.
 */
export const SectionRail: React.FC<SectionRailProps> = React.memo(({ariaLabel, labels, activeIndex, onJump, onExit, onFocusChange}) => {
	const [isFocused, setIsFocused] = useState(false);
	const handleFocus = useCallback(() => {
		setIsFocused(true);
		onFocusChange?.(true);
	}, [onFocusChange]);
	const handleBlur = useCallback(() => {
		setIsFocused(false);
		onFocusChange?.(false);
	}, [onFocusChange]);

	const handleKeyDown = useCallback(
		(event: React.KeyboardEvent<HTMLDivElement>) => {
			const key = event.key;
			if (key === 'ArrowUp' || key === 'ArrowDown') {
				const next = Math.max(0, Math.min(labels.length - 1, activeIndex + (key === 'ArrowUp' ? -1 : 1)));
				if (next !== activeIndex) onJump(next);
			} else if (key === 'ArrowLeft' || key === 'Enter') {
				onExit(activeIndex);
			} else if (key !== 'ArrowRight') {
				return;
			}
			event.preventDefault();
			event.stopPropagation();
		},
		[activeIndex, labels.length, onExit, onJump]
	);

	const handleClick = useCallback(
		(event: React.MouseEvent<HTMLDivElement>) => {
			const index = Number((event.target as HTMLElement).closest('[data-section-index]')?.getAttribute('data-section-index'));
			if (Number.isInteger(index)) onJump(index);
		},
		[onJump]
	);

	const labelStride = Math.ceil(labels.length / MAX_LABELS);

	return (
		<div className={css.railHost}>
			<SpottableDiv
				className={isFocused ? `${css.rail} ${css.focused}` : css.rail}
				spotlightId={SECTION_RAIL_SPOTLIGHT_ID}
				role="scrollbar"
				aria-label={ariaLabel}
				aria-orientation="vertical"
				aria-valuemin={1}
				aria-valuemax={labels.length}
				aria-valuenow={activeIndex + 1}
				aria-valuetext={labels[activeIndex]}
				onFocus={handleFocus}
				onBlur={handleBlur}
				onKeyDown={handleKeyDown}
				onClick={handleClick}
			>
				<div className={css.track} aria-hidden="true" />
				{labels.map((label, index) => {
					const isActive = index === activeIndex;
					const showLabel = isActive || index % labelStride === 0;
					return (
						<div key={`${index}-${label}`} className={isActive ? `${css.section} ${css.active}` : css.section} data-section-index={index}>
							{showLabel && <span className={css.label}>{label}</span>}
							<span className={css.dot} />
						</div>
					);
				})}
			</SpottableDiv>
		</div>
	);
});

SectionRail.displayName = 'SectionRail';

interface FollowingSectionRailProps extends Omit<SectionRailProps, 'activeIndex'> {
	activeIndex: ValueStore<number>;
}

/** A SectionRail whose active section comes from a store: tracking it re-renders the rail, not the list beside it. */
export const FollowingSectionRail: React.FC<FollowingSectionRailProps> = ({activeIndex, ...rest}) => {
	const index = useStoreValue(activeIndex);
	// The list can shrink under the stored index when it refreshes.
	return <SectionRail {...rest} activeIndex={Math.max(0, Math.min(index, rest.labels.length - 1))} />;
};

FollowingSectionRail.displayName = 'FollowingSectionRail';

/** Holds the rail's column while there is nothing to index, so the list beside it keeps its width. */
export const SectionRailSpacer: React.FC = () => <div className={css.railHost} />;

SectionRailSpacer.displayName = 'SectionRailSpacer';
