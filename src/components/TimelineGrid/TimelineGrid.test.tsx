import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react';
import ri from '@enact/ui/resolution';
import Spotlight from '@enact/spotlight';
import {spottableClass} from '@enact/spotlight/Spottable';
import {TimelineGrid} from './TimelineGrid';
import {OnScreenContext} from '../../hooks/useIsOnScreen';
import {focusTimelineViewport} from '../../hooks/useTimelineViewportFocus';
import {MAIN_TIMELINE, type DayGroup, type TimelineAsset, type TimelineBucket} from '../../domain/types';

let scrubberProps: {activeIndex: number; onJump: (timeBucket: string) => void} | undefined;
let mockLayout: {
	layoutMap: Map<string, unknown>;
	heightMap: Map<string, number>;
	bucketHeights: number[];
	bucketOffsets: number[];
};

jest.mock('../DateScrubber/DateScrubber', () => ({
	DateScrubber: (props: {activeIndex: number; onJump: (timeBucket: string) => void}) => {
		scrubberProps = props;
		return <output data-testid="active-bucket">{props.activeIndex}</output>;
	},
}));

const mockCardStyles = new Map<string, unknown>();

jest.mock('../AssetCard', () => ({
	AssetCard: ({asset, style}: {asset: TimelineAsset; style?: unknown}) => {
		mockCardStyles.set(asset.id, style);
		return <button data-testid="asset">{asset.id}</button>;
	},
}));

jest.mock('../DateHeader', () => ({
	DateHeader: ({timeBucket}: {timeBucket: string}) => <h2>{timeBucket}</h2>,
}));

jest.mock('../../hooks/useTimelineLayout', () => ({
	useTimelineLayout: () => mockLayout,
}));

jest.mock('../../hooks/useTimelineViewportFocus', () => ({
	useTimelineViewportFocus: jest.fn(),
	focusTimelineViewport: jest.fn(),
}));

const VIEWPORT_HEIGHT = 1000;

const asset = (id: string, localDateTime: string): TimelineAsset => ({id, type: 'IMAGE', ratio: 1.5, localDateTime, durationSeconds: null});

const dayGroup = (timeBucket: string, ids: string[]): DayGroup => ({
	timeBucket,
	assets: ids.map((id) => asset(id, `${timeBucket}T12:00:00.000Z`)),
	count: ids.length,
});

const buckets: TimelineBucket[] = [
	{timeBucket: '2026-07-01', count: 5},
	{timeBucket: '2026-06-01', count: 5},
	{timeBucket: '2026-05-01', count: 5},
	{timeBucket: '2026-04-01', count: 5},
];

function makeTimeline(loadedMonths = new Map<string, DayGroup[]>(), failedMonths: string[] = []) {
	return {
		scope: MAIN_TIMELINE,
		allBuckets: buckets,
		loadedMonths,
		failedMonths: new Set(failedMonths),
		requestMonths: jest.fn(),
		fetchMonth: jest.fn(),
		setMonthsOnScreen: jest.fn(),
	};
}

// Unloaded months are 10000 px estimates; loaded ones are the sum of their day heights.
function layoutFor(loaded: Map<string, DayGroup[]>, dayHeight: number) {
	const heightMap = new Map<string, number>();
	const bucketHeights = buckets.map((bucket) => {
		const groups = loaded.get(bucket.timeBucket);
		if (!groups) return 10000;
		groups.forEach((group) => heightMap.set(group.timeBucket, dayHeight));
		return groups.length * dayHeight;
	});
	const bucketOffsets = bucketHeights.map((_, index) => bucketHeights.slice(0, index).reduce((sum, height) => sum + height, 0));
	return {layoutMap: new Map(), heightMap, bucketHeights, bucketOffsets};
}

function scroller(container: HTMLElement): HTMLElement {
	const node = container.querySelector<HTMLElement>('.scroller')!;
	Object.defineProperty(node, 'clientHeight', {value: VIEWPORT_HEIGHT, configurable: true});
	return node;
}

function scrollTo(node: HTMLElement, top: number) {
	node.scrollTop = top;
	fireEvent.scroll(node);
}

const renderedIds = () => screen.queryAllByTestId('asset').map((card) => card.textContent);

beforeEach(() => {
	scrubberProps = undefined;
	mockCardStyles.clear();
	window.innerHeight = VIEWPORT_HEIGHT;
	mockLayout = layoutFor(new Map(), 0);
});

describe('TimelineGrid month skeleton', () => {
	test('mounts only the days around the viewport', () => {
		const june = [dayGroup('2026-06-20', ['a']), dayGroup('2026-06-10', ['b'])];
		const loaded = new Map([['2026-06-01', june]]);
		mockLayout = layoutFor(loaded, 3000);
		const {container} = render(<TimelineGrid contentWidth={1920} timeline={makeTimeline(loaded)} />);

		// June starts at 10000, under a 10000 px July estimate: one viewport of overscan doesn't reach it.
		expect(renderedIds()).toEqual([]);
		scrollTo(scroller(container), 12000);
		expect(renderedIds()).toEqual(['a', 'b']);
		expect(screen.getAllByRole('heading').map((heading) => heading.textContent)).toEqual(['2026-06-20', '2026-06-10']);
	});

	test('requests the months around the viewport, plus one each way', () => {
		const timeline = makeTimeline();
		const {container} = render(<TimelineGrid contentWidth={1920} timeline={timeline} />);
		expect(timeline.requestMonths).toHaveBeenLastCalledWith(['2026-07-01', '2026-06-01']);

		scrollTo(scroller(container), 25000);
		expect(timeline.requestMonths).toHaveBeenLastCalledWith(['2026-06-01', '2026-05-01', '2026-04-01']);
		expect(screen.getByTestId('active-bucket').textContent).toBe('2');
	});

	test('scrubber jump scrolls to the month offset immediately and retries failed months', () => {
		const timeline = makeTimeline();
		const {container} = render(<TimelineGrid contentWidth={1920} timeline={timeline} />);
		const node = scroller(container);

		act(() => scrubberProps?.onJump('2026-05-01'));

		expect(node.scrollTop).toBe(20000);
		expect(timeline.requestMonths).toHaveBeenCalledWith(['2026-05-01'], {retryFailed: true});
		expect(screen.getByTestId('active-bucket').textContent).toBe('2');
	});

	test('a jump fetches the months on screen before their neighbours', () => {
		const timeline = makeTimeline();
		const {rerender} = render(<TimelineGrid contentWidth={1920} timeline={timeline} />);

		act(() => scrubberProps?.onJump('2026-05-01'));
		expect(timeline.requestMonths).toHaveBeenLastCalledWith(['2026-05-01']);

		const loaded = new Map([['2026-05-01', [dayGroup('2026-05-20', ['m1'])]]]);
		mockLayout = layoutFor(loaded, 3000);
		rerender(<TimelineGrid contentWidth={1920} timeline={{...timeline, loadedMonths: loaded}} />);
		expect(timeline.requestMonths).toHaveBeenLastCalledWith(['2026-07-01', '2026-06-01', '2026-05-01', '2026-04-01']);
	});

	test('a jump the DOM rounds a pixel short of the month still reports that month', () => {
		mockLayout = {layoutMap: new Map(), heightMap: new Map(), bucketHeights: [10000.5, 10000.5, 10000.5, 10000.5], bucketOffsets: [0, 10000.5, 20001, 30001.5]};
		const {container} = render(<TimelineGrid contentWidth={1920} timeline={makeTimeline()} />);
		const node = scroller(container);

		act(() => scrubberProps?.onJump('2026-06-01'));
		scrollTo(node, 10000);

		expect(screen.getByTestId('active-bucket').textContent).toBe('1');
	});

	test('a month loading above keeps the on-screen content in place', () => {
		const may = [dayGroup('2026-05-20', ['m1']), dayGroup('2026-05-10', ['m2'])];
		let loaded = new Map([['2026-05-01', may]]);
		mockLayout = layoutFor(loaded, 5000);
		const timeline = makeTimeline(loaded);
		const {container, rerender} = render(<TimelineGrid contentWidth={1920} timeline={timeline} />);
		const node = scroller(container);
		scrollTo(node, 21000); // 1000 px into May's first day

		// July loads and is much shorter than its 10000 px estimate.
		loaded = new Map([...loaded, ['2026-07-01', [dayGroup('2026-07-04', ['j1'])]]]);
		mockLayout = layoutFor(loaded, 5000);
		rerender(<TimelineGrid contentWidth={1920} timeline={makeTimeline(loaded)} />);

		expect(node.scrollTop).toBe(16000); // still 1000 px into May's first day
	});

	test('far down, thumbnails that get smaller keep the day on screen, though the browser has cut the scroll position', () => {
		const loaded = new Map(buckets.map(({timeBucket}) => [timeBucket, [dayGroup(timeBucket, [timeBucket])]]));
		mockLayout = layoutFor(loaded, 5000);
		const {container, rerender} = render(<TimelineGrid contentWidth={1920} timeline={makeTimeline(loaded)} />);
		const node = scroller(container);
		const contentHeight = () => mockLayout.bucketHeights.reduce((sum, height) => sum + height, 0);
		let top = 0;
		Object.defineProperty(node, 'scrollHeight', {get: contentHeight});
		Object.defineProperty(node, 'scrollTop', {get: () => Math.min(top, contentHeight() - VIEWPORT_HEIGHT), set: (value: number) => { top = value; }});
		scrollTo(node, 10000); // the start of May

		mockLayout = layoutFor(loaded, 2000);
		rerender(<TimelineGrid contentWidth={1920} timeline={makeTimeline(new Map(loaded))} />);

		expect(node.scrollTop).toBe(4000);
	});

	test('keeps the focused card mounted while a month loads above it', () => {
		const may = [dayGroup('2026-05-20', ['m1'])];
		let loaded = new Map([['2026-05-01', may]]);
		mockLayout = layoutFor(loaded, 3000);
		const {container, rerender} = render(<TimelineGrid contentWidth={1920} timeline={makeTimeline(loaded)} />);
		scrollTo(scroller(container), 20500);
		const card = screen.getByText('m1');
		card.focus();

		loaded = new Map([...loaded, ['2026-07-01', [dayGroup('2026-07-04', ['j1'])]]]);
		mockLayout = layoutFor(loaded, 3000);
		rerender(<TimelineGrid contentWidth={1920} timeline={makeTimeline(loaded)} />);

		expect(screen.getByText('m1')).toBe(card);
		expect(document.activeElement).toBe(card);
	});

	describe('a first month that loads last, much higher than its estimate', () => {
		const june = new Map([['2026-06-01', [dayGroup('2026-06-20', ['m1'])]]]);
		const both = new Map([...june, ['2026-07-01', Array.from({length: 4}, (_, i): DayGroup => dayGroup(`2026-07-${20 - i}`, [`j${i}`]))]]);
		// July is estimated at half a screen, with June in view under it, and turns out four screens high.
		const layout = (loaded: Map<string, DayGroup[]>, july: number) => ({
			...layoutFor(loaded, 1000),
			bucketHeights: [july, 1000, 10000, 10000],
			bucketOffsets: [0, july, july + 1000, july + 11000],
		});
		const open = () => {
			mockLayout = layout(june, 500);
			const {container, rerender} = render(<TimelineGrid contentWidth={1920} timeline={makeTimeline(june)} />);
			const node = scroller(container);
			return {
				node,
				loadJuly: () => {
					mockLayout = layout(both, 4000);
					rerender(<TimelineGrid contentWidth={1920} timeline={makeTimeline(both)} />);
				},
			};
		};

		test('is what the grid opens on', () => {
			const {node, loadJuly} = open();
			loadJuly();
			expect(node.scrollTop).toBe(0);
			expect(renderedIds()).toEqual(['j0', 'j1']);
		});

		test('leaves in place, with the focus, a photo the user has already gone to', () => {
			const {node, loadJuly} = open();
			const card = screen.getByText('m1');
			act(() => card.focus());
			loadJuly();
			expect(node.scrollTop).toBe(3500);
			expect(document.activeElement).toBe(card);
		});

		test('leaves it in place after scrolling back to the top too', () => {
			const {node, loadJuly} = open();
			act(() => screen.getByText('m1').focus());
			scrollTo(node, 100);
			scrollTo(node, 0);
			loadJuly();
			expect(node.scrollTop).toBe(3500);
		});
	});

	describe('a month that loads between the first photos and the one in focus', () => {
		const loaded = new Map([['2026-07-01', [dayGroup('2026-07-20', ['j1'])]], ['2026-05-01', [dayGroup('2026-05-20', ['m1']), dayGroup('2026-05-10', ['m2'])]]]);
		const all = new Map([...loaded, ['2026-06-01', Array.from({length: 10}, (_, i): DayGroup => dayGroup(`2026-06-${20 - i}`, [`june${i}`]))]]);
		// June is estimated at 300 px, so May is on the first screen too, and turns out three screens high.
		const layout = (months: Map<string, DayGroup[]>, june: number) => ({...layoutFor(months, 300), bucketHeights: [300, june, 600, 10000], bucketOffsets: [0, 300, 300 + june, 900 + june]});
		const page = (months: Map<string, DayGroup[]>, isCovered = false, isOnScreen = true) => (
			<>
				<button>menu</button>
				<OnScreenContext.Provider value={isOnScreen}>
					<TimelineGrid contentWidth={1920} timeline={makeTimeline(months)} isCovered={isCovered} />
				</OnScreenContext.Provider>
			</>
		);
		const focus = (...names: string[]) => names.forEach((name) => act(() => screen.getByText(name).focus()));
		const open = () => {
			mockLayout = layout(loaded, 300);
			const {container, rerender} = render(page(loaded));
			return {
				node: scroller(container),
				load: () => {
					mockLayout = layout(all, 3000);
					rerender(page(all));
				},
				openViewer: () => rerender(page(loaded, true)),
				openPage: () => rerender(page(loaded, false, false)),
			};
		};

		test('leaves that one in place, with the focus', () => {
			const {node, load} = open();
			// From one day to another: the last one counts.
			focus('j1', 'm1', 'm2');
			const card = screen.getByText('m2');
			load();
			expect(node.scrollTop).toBe(2700);
			expect(document.activeElement).toBe(card);
		});

		test('leaves the first ones in place once the focus has gone to the menu', () => {
			const {node, load} = open();
			focus('m2', 'menu');
			load();
			expect(node.scrollTop).toBe(0);
		});

		test('leaves it in place too when the focus has gone and come back', () => {
			const {node, load} = open();
			focus('m2', 'menu', 'm2');
			load();
			expect(node.scrollTop).toBe(2700);
		});

		test.each(['openViewer', 'openPage'] as const)('leaves it in place too when the focus is to come back to it: %s', (cover) => {
			const grid = open();
			focus('m2');
			grid[cover]();
			act(() => screen.getByText('m2').blur());
			grid.load();
			expect(grid.node.scrollTop).toBe(2700);
		});
	});

	test('a jump opens on its month again, even after browsing photos', () => {
		const may = new Map([['2026-05-01', [dayGroup('2026-05-20', ['m1'])]]]);
		const layout = (loaded: Map<string, DayGroup[]>) => ({...layoutFor(loaded, 900), bucketHeights: [10000, loaded.has('2026-06-01') ? 900 : 500, 900, 10000], bucketOffsets: [0, 10000, loaded.has('2026-06-01') ? 10900 : 10500, 11800]});
		mockLayout = layout(may);
		const {container, rerender} = render(<TimelineGrid contentWidth={1920} timeline={makeTimeline(may)} />);
		scrollTo(scroller(container), 10500);
		act(() => screen.getByText('m1').focus());
		act(() => scrubberProps?.onJump('2026-06-01'));
		const both = new Map([...may, ['2026-06-01', [dayGroup('2026-06-20', ['j1'])]]]);
		mockLayout = layout(both);
		rerender(<TimelineGrid contentWidth={1920} timeline={makeTimeline(both)} />);
		expect(scroller(container).scrollTop).toBe(10000);
	});

	test('mounts only the rows of a long day that are around the viewport, with stable card styles', () => {
		const ids = Array.from({length: 20}, (_, i) => `r${i}`);
		const day = dayGroup('2026-06-20', ids);
		const assetLayouts = ids.map((_, i) => ({top: i * 500, left: 0, width: 300, height: 400}));
		mockLayout = {
			layoutMap: new Map([['2026-06-20', {totalHeight: 10000, assetLayouts}]]),
			heightMap: new Map([['2026-06-20', ri.scale(128) + 10000]]),
			bucketHeights: [],
			bucketOffsets: [],
		};
		const {container} = render(<TimelineGrid contentWidth={1920} groups={[day]} />);
		expect(renderedIds()).toEqual(['r0', 'r1', 'r2', 'r3']);

		const node = scroller(container);
		scrollTo(node, 3000);
		expect(renderedIds()).toContain('r9');
		expect(renderedIds()).not.toContain('r1');
		const style = mockCardStyles.get('r6');

		scrollTo(node, 3200);
		expect(renderedIds()).toContain('r10');
		expect(mockCardStyles.get('r6')).toBe(style);
	});
});

describe('TimelineGrid months that failed to load', () => {
	beforeAll(() => Spotlight.initialize({selector: `.${spottableClass}`, restrict: 'none'}));
	afterAll(() => Spotlight.terminate());

	const retryButton = () => screen.queryByRole('button', {name: 'Try again'});

	test('say so on screen, and load again from a Try again button that has the focus', () => {
		const {rerender} = render(<TimelineGrid contentWidth={1920} timeline={makeTimeline()} />);
		expect(retryButton()).toBeNull();

		// The whole first screen failed: one message, whatever the number of months.
		const failed = makeTimeline(new Map(), ['2026-07-01', '2026-06-01']);
		rerender(<TimelineGrid contentWidth={1920} timeline={failed} />);
		expect(screen.getAllByText('Couldn’t load these photos.')).toHaveLength(1);
		expect(document.activeElement).toBe(retryButton());

		fireEvent.click(retryButton()!);
		expect(failed.requestMonths).toHaveBeenLastCalledWith(['2026-07-01'], {retryFailed: true});

		rerender(<TimelineGrid contentWidth={1920} timeline={makeTimeline()} />);
		expect(retryButton()).toBeNull();
		expect(screen.getByText('Loading…')).toBeTruthy();

		(focusTimelineViewport as jest.Mock).mockClear();
		const loaded = new Map([['2026-07-01', [dayGroup('2026-07-04', ['j1'])]]]);
		mockLayout = layoutFor(loaded, 3000);
		rerender(<TimelineGrid contentWidth={1920} timeline={makeTimeline(loaded)} />);
		expect(screen.queryByText('Loading…')).toBeNull();
		expect(focusTimelineViewport).toHaveBeenCalledTimes(1);
	});

	test('covered by the whole screen, leave the focus alone', () => {
		const {rerender} = render(<TimelineGrid contentWidth={1920} timeline={makeTimeline()} isCovered />);
		rerender(<TimelineGrid contentWidth={1920} timeline={makeTimeline(new Map(), ['2026-07-01'])} isCovered />);
		expect(retryButton()).toBeTruthy();
		expect(document.activeElement).toBe(document.body);
	});

	test('back online by itself, the photos take the focus of Try again', () => {
		const {rerender} = render(<TimelineGrid contentWidth={1920} timeline={makeTimeline(new Map(), ['2026-07-01'])} />);
		expect(document.activeElement).toBe(retryButton());
		rerender(<TimelineGrid contentWidth={1920} timeline={makeTimeline()} />);
		expect(document.activeElement).toBe(document.body);
		(focusTimelineViewport as jest.Mock).mockClear();
		const loaded = new Map([['2026-07-01', [dayGroup('2026-07-04', ['j1'])]]]);
		mockLayout = layoutFor(loaded, 3000);
		rerender(<TimelineGrid contentWidth={1920} timeline={makeTimeline(loaded)} />);
		expect(focusTimelineViewport).toHaveBeenCalledTimes(1);
	});

	test('mounted after a failure, gives the lost focus to its first photos, not on a normal opening', () => {
		(focusTimelineViewport as jest.Mock).mockClear();
		const loaded = new Map([['2026-07-01', [dayGroup('2026-07-04', ['j1'])]]]);
		for (const takesLostFocus of [false, true]) {
			mockLayout = layoutFor(new Map(), 0);
			const {rerender, unmount} = render(<TimelineGrid contentWidth={1920} timeline={makeTimeline()} takesLostFocus={takesLostFocus} />);
			expect(focusTimelineViewport).not.toHaveBeenCalled();
			mockLayout = layoutFor(loaded, 3000);
			rerender(<TimelineGrid contentWidth={1920} timeline={makeTimeline(loaded)} takesLostFocus={takesLostFocus} />);
			expect(focusTimelineViewport).toHaveBeenCalledTimes(takesLostFocus ? 1 : 0);
			unmount();
		}
	});

	test('a first month that failed, tried again from the photos under it, opens on its start', () => {
		const layout = (loaded: Map<string, DayGroup[]>, july: number) => ({
			...layoutFor(loaded, 1000),
			bucketHeights: [july, 1000, 10000, 10000],
			bucketOffsets: [0, july, july + 1000, july + 11000],
		});
		const june = new Map([['2026-06-01', [dayGroup('2026-06-20', ['m1'])]]]);
		mockLayout = layout(june, 500);
		const {container, rerender} = render(<TimelineGrid contentWidth={1920} timeline={makeTimeline(june, ['2026-07-01'])} />);
		const node = scroller(container);
		act(() => screen.getByText('m1').focus());
		act(() => retryButton()!.focus());
		fireEvent.click(retryButton()!);
		const both = new Map([...june, ['2026-07-01', [dayGroup('2026-07-20', ['j1']), dayGroup('2026-07-10', ['j2'])]]]);
		mockLayout = layout(both, 2000);
		rerender(<TimelineGrid contentWidth={1920} timeline={makeTimeline(both)} />);
		expect(node.scrollTop).toBe(0);
	});

	test('failing again brings the focus back to Try again', () => {
		const failed = () => makeTimeline(new Map(), ['2026-07-01']);
		const {rerender} = render(<TimelineGrid contentWidth={1920} timeline={failed()} />);
		fireEvent.click(retryButton()!);
		rerender(<TimelineGrid contentWidth={1920} timeline={makeTimeline()} />);
		expect(document.activeElement).toBe(document.body);
		rerender(<TimelineGrid contentWidth={1920} timeline={failed()} />);
		expect(document.activeElement).toBe(retryButton());
	});

	test('below loaded photos, are within reach of the D-pad without taking the focus', () => {
		const loaded = new Map([['2026-07-01', [dayGroup('2026-07-04', ['j1'])]]]);
		mockLayout = layoutFor(loaded, 1200);
		render(<TimelineGrid contentWidth={1920} timeline={makeTimeline(loaded, ['2026-06-01'])} />);
		// June starts 200 px under the screen: Down must find something there.
		expect(retryButton()).toBeTruthy();
		expect(document.activeElement).toBe(document.body);
	});

	test('far from the screen, show nothing', () => {
		render(<TimelineGrid contentWidth={1920} timeline={makeTimeline(new Map(), ['2026-04-01'])} />);
		expect(retryButton()).toBeNull();
	});
});
