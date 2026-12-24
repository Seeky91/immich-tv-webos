import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react';
import Spotlight from '@enact/spotlight';
import {spottableClass} from '@enact/spotlight/Spottable';
import {slideshowSettings} from '../hooks/useSlideshowSettings';
import type {AccountPanel} from '../views/AccountPanel/AccountPanel';
import {simulateScreen} from '../testing/simulatedScreen';
import App from './App';

// Whatever an account was loading when it is left, nothing more is asked in its name. The whole app is real, but for
// the account panel, the server and the page geometry.
jest.mock('@enact/webos/application', () => ({platformBack: jest.fn()}));
const mockPanel: {props: Partial<React.ComponentProps<typeof AccountPanel>>} = {props: {}};
jest.mock('../views/AccountPanel/AccountPanel', () => ({
	AccountPanel: (props: typeof mockPanel.props) => {
		mockPanel.props = props;
		return null;
	},
}));

const ANSWER_MS = 100;
const MONTHS = ['2026-07-01', '2026-06-01', '2026-05-01'];
const video = {id: 'v', type: 'VIDEO', localDateTime: '2026-07-01T12:00:00.000Z', fileCreatedAt: '2026-07-01T12:00:00.000Z', exifInfo: {city: 'Lisbon'}};
const month = {id: ['v'], isImage: [false], fileCreatedAt: ['2026-07-01T12:00:00.000Z'], duration: ['1'], ratio: [1], localOffsetHours: [0]};
const album = {id: 'al', albumName: 'Italy', assetCount: 3, createdAt: '', order: 'desc', ownerId: 'mum'};
const answers: Record<string, unknown> = {
	'/users/me': {id: 'user'},
	'/timeline/buckets': MONTHS.map((timeBucket) => ({timeBucket, count: 1})),
	'/timeline/bucket': month,
	'/albums': [album],
	'/albums/al': album,
	'/people': {people: [{id: 'zoe', name: 'Zoe'}], hasNextPage: true},
	'/server/version': {major: 3, minor: 4, patch: 3},
	'/search/cities': [video],
	// Never a photo to show: a slideshow draws again.
	'/search/random': [video],
	'/search/metadata': {assets: {items: [video], nextPage: '2'}},
	'/search/smart': {assets: {items: [video], nextPage: '2'}},
	'/server/features': {smartSearch: true},
};

let status: number;
// The requests not interrupted yet, by the account that sent them, but for the check that a refused session is over:
// it may be sent while the next account opens, and holds back none of its photos.
let underWay: string[];
let asked: {path: string; token: string}[];
const askedBy = (token: string) => asked.filter((request) => request.token === token).map(({path}) => path);

const wait = async (ms: number) => {
	for (let i = 0; i < 5; i++) await act(() => jest.advanceTimersByTimeAsync(ms / 5));
};
const waitFor = async (path: string, token = 'mum') => {
	for (let i = 0; i < 100 && !askedBy(token).includes(path); i++) await wait(10);
	expect(askedBy(token)).toContain(path);
};
/** Once everything on screen has loaded. */
const choose = async (text: string) => {
	await wait(10 * ANSWER_MS);
	asked = [];
	click(text);
};
const click = (text: string) => {
	fireEvent.click(screen.getAllByText(text)[0]!.closest(`.${spottableClass}`)!);
};

const account = (name: string, addedAt: number) => ({id: name, baseUrl: 'http://home', method: 'USER_CREDENTIALS', email: `${name}@x`, accessToken: name, addedAt});

beforeEach(() => {
	jest.useFakeTimers();
	simulateScreen();
	jest.spyOn(console, 'error').mockImplementation(() => {});
	Spotlight.initialize({selector: `.${spottableClass}`, restrict: 'none'});
	slideshowSettings.set({intervalSeconds: 10, order: 'shuffle'});
	localStorage.setItem('immich_accounts', JSON.stringify({version: 2, accounts: [account('mum', 1), account('dad', 2)], defaultAccountId: null, lastActiveAccountId: 'mum'}));
	status = 200;
	asked = [];
	underWay = [];
	global.fetch = jest.fn(async (url: string, {headers, signal}: {headers: Record<string, string>; signal: AbortSignal}) => {
		const path = url.replace('http://home/api', '').replace(/\?.*/, '');
		const token = headers.Authorization!.replace('Bearer ', '');
		asked.push({path, token});
		if (path !== '/users/me') underWay.push(token);
		const end = () => {
			const index = underWay.indexOf(token);
			underWay = underWay.filter((_, i) => i !== index);
		};
		signal.addEventListener('abort', end);
		await new Promise((resolve) => setTimeout(resolve, ANSWER_MS));
		if (!signal.aborted) end();
		const answer = token === 'mum' ? status : 200;
		return {ok: answer < 400, status: answer, statusText: '', text: async () => JSON.stringify(answer < 400 ? answers[path] : {})};
	}) as unknown as typeof fetch;
});
afterEach(() => {
	Spotlight.terminate();
	jest.restoreAllMocks();
	jest.useRealTimers();
});

const openApp = async () => {
	render(<App />);
	await waitFor('/timeline/buckets');
	click('Account');
	expect(mockPanel.props.activeAccountId).toBe('mum');
};
// What is on its way when the account is left, the request to wait for, and the way there.
const LOADING: [string, string, string[]][] = [
	['the index of the photos', '/timeline/buckets', []],
	['months', '/timeline/bucket', []],
	['the albums', '/albums', ['Albums']],
	['an album', '/albums/al', ['Albums', 'Italy']],
	['the months of an album', '/timeline/bucket', ['Albums', 'Italy']],
	['the photos of a slideshow', '/search/random', ['Albums', 'Italy', 'Slideshow']],
	['the people', '/people', ['Search']],
	['the photos of someone', '/timeline/bucket', ['Search', 'Zoe']],
	['what a search can go by', '/server/features', ['Search']],
	['the photos that match a description', '/search/smart', ['Search', 'Sunset']],
	['the photos that a filter keeps, page after page', '/search/metadata', ['Search', 'Type', 'Videos']],
	['the places to choose from', '/search/cities', ['Search', 'Place']],
	['the months to choose from', '/timeline/buckets', ['Search', 'Date']],
	['the places', '/search/cities', ['Explore']],
	['the photos of a place, page after page', '/search/metadata', ['Explore', 'Lisbon']],
	['what Explore can offer', '/server/version', ['Explore']],
	['everyone, page after page', '/people', ['Explore', 'See all']],
	['the videos, page after page', '/search/metadata', ['Explore', 'Videos']],
	['the last photos added', '/timeline/bucket', ['Explore', 'Recently added']],
	['the archive', '/timeline/bucket', ['Explore', 'Archive']],
	['the favorites', '/timeline/bucket', ['Favorites']],
	['the check of the server', '/server/version', ['Settings', 'About and help']],
];
const LEAVING: [string, () => Promise<void>][] = [
	['signed out', async () => act(() => mockPanel.props.onRemove!('mum'))],
	['switched', async () => {
		act(() => mockPanel.props.onSwitch!('dad'));
		// The account on screen stays until the other one opens.
		await waitFor('/timeline/buckets', 'dad');
	}],
];

describe.each(LEAVING)('%s', (_, leave) => {
	describe.each(LOADING)('while loading %s', (__, path, way) => {
		test.each([200, 401, 503])('nothing is asked once the server has answered %d', async (code) => {
			await openApp();
			for (const text of way) await choose(text);
			await waitFor(path);
			status = code;
			await leave();
			// Chromium keeps the next account waiting for the answer to the same address.
			expect(underWay).not.toContain('mum');
			const before = askedBy('mum').length;
			await wait(5 * 60 * 1000);
			expect(askedBy('mum').slice(before)).toEqual([]);
			await waitFor('/timeline/bucket', 'dad');
		});
	});

	test('while checking what is new on the server: the photos on screen are not read again', async () => {
		await openApp();
		await wait(10 * ANSWER_MS);
		asked = [];
		act(() => void window.dispatchEvent(new Event('visibilitychange')));
		await waitFor('/timeline/buckets');
		await leave();
		const before = askedBy('mum').length;
		await wait(5 * 60 * 1000);
		expect(askedBy('mum').slice(before)).toEqual([]);
	});
});
