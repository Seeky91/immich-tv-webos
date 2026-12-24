import {act, renderHook} from '@testing-library/react';
import type {DayGroup, TimelineAsset} from '../domain/types';
import {useFullScreen} from './useFullScreen';
import type {Timeline} from './useTimeline';

const asset = (id: string): TimelineAsset => ({
	id,
	type: 'IMAGE',
	ratio: 1,
	localDateTime: '2026-07-01T12:00:00.000Z',
	durationSeconds: null,
});
const day = (...ids: string[]): DayGroup => ({timeBucket: '2026-07-01', assets: ids.map(asset), count: ids.length});

function open(...ids: string[]) {
	const onClose = jest.fn();
	const {result, rerender} = renderHook(({groups}) => useFullScreen({groups, onClose}), {initialProps: {groups: [day(...ids)]}});
	return {
		onClose,
		current: () => result.current,
		go: (move: (fullScreen: ReturnType<typeof useFullScreen>) => void) => act(() => move(result.current)),
		load: (...newIds: string[]) => rerender({groups: [day(...newIds)]}),
	};
}

test('keeps the same photo open when others come before it', () => {
	const {current, go, load} = open('b', 'c');
	go((screen) => screen.openPhoto(asset('b')));
	expect(current()).toMatchObject({isOpen: true, index: 0});
	load('a', 'b', 'c');
	expect(current()).toMatchObject({isOpen: true, index: 1});
});

test('two pages turned before the screen follows count for two, and the ends hold', () => {
	const {current, go} = open('a', 'b', 'c');
	go((screen) => screen.openPhoto(asset('a')));
	go((screen) => {
		screen.navigate('next');
		screen.navigate('next');
		screen.navigate('next');
	});
	expect(current().index).toBe(2);
	go((screen) => screen.navigate('prev'));
	expect(current().index).toBe(1);
});

test('a photo that is there twice does not hold the next ones back', () => {
	const {current, go, load} = open('a', 'b', 'c', 'b', 'd');
	go((screen) => screen.openPhoto(asset('c')));
	const turn = (direction: 'prev' | 'next') => {
		go((screen) => screen.navigate(direction));
		return current().index;
	};
	expect([turn('next'), turn('next'), turn('prev'), turn('prev'), turn('prev')]).toEqual([3, 4, 3, 2, 1]);
	load('new', 'a', 'b', 'c', 'd');
	expect(current().index).toBe(2);
});

test('a photo that is not loaded opens at once, alone until it is', () => {
	const {current, go, load} = open('a');
	go((screen) => screen.openPhoto(asset('z')));
	expect(current()).toMatchObject({isOpen: true, index: 0, assets: [asset('z')]});
	go((screen) => screen.navigate('next'));
	expect(current().assets[current().index]).toEqual(asset('z'));
	load('a', 'z');
	expect(current()).toMatchObject({isOpen: true, index: 1});
	expect(current().assets).toHaveLength(2);
	go((screen) => screen.navigate('prev'));
	expect(current().index).toBe(0);
});

test.each([['next', 'c'], ['prev', 'a']] as const)('a photo deleted on the server while it is open stays there, and %s leads on from it', (direction, neighbour) => {
	const {current, go, load} = open('a', 'b', 'c');
	go((screen) => screen.openPhoto(asset('b')));
	load('a', 'c');
	expect(current().assets[current().index]).toEqual(asset('b'));
	go((screen) => screen.navigate(direction));
	expect(current().assets).toEqual([asset('a'), asset('c')]);
	expect(current().assets[current().index]).toEqual(asset(neighbour));
});

test('asks for the month of the photo first, and for those next to it once it is there', () => {
	const buckets = ['2026-08-01', '2026-07-01', '2026-06-01', '2026-05-01'].map((timeBucket) => ({timeBucket, count: 1}));
	const requestMonths = jest.fn();
	const timeline = (...loaded: string[]) => ({allBuckets: buckets, loadedMonths: new Map(loaded.map((month) => [month, [day('b')]])), failedMonths: new Set(), requestMonths}) as unknown as Timeline;
	const {result, rerender} = renderHook((props) => useFullScreen({...props, onClose: jest.fn()}), {initialProps: {timeline: timeline()}});
	act(() => result.current.openPhoto(asset('b')));
	expect(requestMonths.mock.calls).toEqual([[['2026-07-01']]]);
	rerender({timeline: timeline('2026-07-01')});
	expect(requestMonths).toHaveBeenLastCalledWith(['2026-08-01', '2026-07-01', '2026-06-01']);
});

test('says which photo was seen last when it closes, and none after a slideshow of the page', () => {
	const {current, go, onClose} = open('a', 'b');
	go((screen) => screen.openPhoto(asset('a')));
	go((screen) => screen.navigate('next'));
	go((screen) => screen.closePhoto());
	expect(current().isOpen).toBe(false);
	expect(onClose.mock.calls).toEqual([[asset('b')]]);

	go((screen) => screen.startSlideshow());
	expect(current()).toMatchObject({isOpen: true, slideshow: {start: null}});
	go((screen) => screen.exitSlideshow(asset('b')));
	expect(current().isOpen).toBe(false);
	expect(onClose).toHaveBeenLastCalledWith(null);
});
