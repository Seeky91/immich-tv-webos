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
	go((n) => n.goTo('explore'));
	go((n) => n.openDetail({kind: 'place', city: 'Oslo'}));
	go((n) => n.openDetail({kind: 'album', albumId: 'al1'}));
	expect(current().details).toEqual([{kind: 'place', city: 'Oslo'}, {kind: 'album', albumId: 'al1'}]);
	go((n) => n.closeDetail());
	expect(current()).toMatchObject({view: 'explore', details: [{kind: 'place', city: 'Oslo'}]});
	go((n) => n.closeDetail());
	expect(current()).toMatchObject({view: 'explore', details: []});
});

test('any entry of the menu closes the pages, that of the open view too, and begins a visit', () => {
	const {current, go} = open();
	go((n) => n.goTo('albums'));
	const {visit} = current();
	go((n) => n.openDetail({kind: 'album', albumId: 'al1'}));
	expect(current().visit).toBe(visit);
	go((n) => n.goTo('albums'));
	expect(current()).toMatchObject({view: 'albums', details: [], visit: visit + 1});
	go((n) => n.openDetail({kind: 'album', albumId: 'al1'}));
	go((n) => n.goTo('photos'));
	expect(current()).toMatchObject({view: 'photos', details: [], visit: visit + 2});
});
