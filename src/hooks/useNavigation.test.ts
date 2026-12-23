import {act, renderHook} from '@testing-library/react';
import {useNavigation} from './useNavigation';

const open = () => {
	const {result} = renderHook(() => useNavigation());
	return {current: () => result.current, go: (move: (n: ReturnType<typeof useNavigation>) => void) => act(() => move(result.current))};
};

test('starts on Photos, with no page open', () => {
	expect(open().current()).toMatchObject({view: 'photos', details: []});
});

test('pages open one over the other and close one at a time', () => {
	const {current, go} = open();
	go((n) => n.goTo('places'));
	go((n) => n.openDetail({kind: 'place', city: 'Oslo'}));
	go((n) => n.openDetail({kind: 'album', albumId: 'al1'}));
	expect(current().details).toEqual([{kind: 'place', city: 'Oslo'}, {kind: 'album', albumId: 'al1'}]);
	go((n) => n.closeDetail());
	expect(current()).toMatchObject({view: 'places', details: [{kind: 'place', city: 'Oslo'}]});
	go((n) => n.closeDetail());
	expect(current()).toMatchObject({view: 'places', details: []});
});

test('another view closes the pages, the one already open leaves them', () => {
	const {current, go} = open();
	go((n) => n.goTo('albums'));
	go((n) => n.openDetail({kind: 'album', albumId: 'al1'}));
	go((n) => n.goTo('albums'));
	expect(current().details).toHaveLength(1);
	go((n) => n.goTo('photos'));
	expect(current()).toMatchObject({view: 'photos', details: []});
	go((n) => n.goTo('albums'));
	expect(current().details).toEqual([]);
});
