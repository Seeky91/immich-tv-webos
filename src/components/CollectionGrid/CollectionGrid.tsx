import React from 'react';
import Scroller from '@enact/sandstone/Scroller';
import {BackButton} from '../HeaderButton/HeaderButton';
import css from './CollectionGrid.module.less';

export type CollectionScrollTo = (options: {position: {y: number}; animate: boolean}) => void;

interface CollectionGridProps {
	title: string;
	subtitle?: string;
	/** For a page opened over another: an arrow before the title. */
	onBack?: () => void;
	/** Controls on the title row; the subtitle then moves to the far end of the row. */
	toolbar?: React.ReactNode;
	/** Fixed column on the right edge of the cards. */
	rail?: React.ReactNode;
	/** Shown when no card is: the children may all be hidden rather than gone. */
	emptyMessage?: string;
	cbScrollTo?: (scrollTo: CollectionScrollTo) => void;
	onScrollStop?: (event: {scrollTop: number; reachedEdgeInfo?: {bottom?: boolean}}) => void;
	onFocus?: React.FocusEventHandler<HTMLDivElement>;
	children: React.ReactNode;
}

/** Distance from the top of the scrolling page down to one of its descendants. */
export function offsetInCollection(element: Element): number | null {
	const page = element.closest(`.${css.page}`);
	return page ? element.getBoundingClientRect().top - page.getBoundingClientRect().top : null;
}

/** Scrollable page of poster cards (albums, places) under a page title. */
export const CollectionGrid: React.FC<CollectionGridProps> = ({title, subtitle, onBack, toolbar, rail, emptyMessage, cbScrollTo, onScrollStop, onFocus, children}) => (
	<div className={css.layout} onFocus={onFocus}>
		<Scroller
			direction="vertical"
			scrollMode="native"
			verticalScrollbar="hidden"
			className={css.scroller}
			cbScrollTo={cbScrollTo}
			onScrollStop={onScrollStop}
		>
			<div className={rail ? `${css.page} ${css.pageBesideRail}` : css.page}>
				<div className={toolbar || onBack ? `${css.header} ${css.headerWithTools}` : css.header}>
					{onBack && <div className={css.back}><BackButton onClick={onBack} /></div>}
					<span className={css.title}>{title}</span>
					{toolbar && <div className={css.tools}>{toolbar}</div>}
					{subtitle && <span className={toolbar ? css.count : css.subtitle}>{subtitle}</span>}
				</div>
				{emptyMessage && <div className={css.empty}>{emptyMessage}</div>}
				<div className={css.grid}>{children}</div>
			</div>
		</Scroller>
		{rail}
	</div>
);

CollectionGrid.displayName = 'CollectionGrid';
