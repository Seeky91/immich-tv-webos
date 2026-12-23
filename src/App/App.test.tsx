import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {platformBack} from '@enact/webos/application';
import {AuthMethod} from '../api/types';
import type {AccountPanel} from '../views/AccountPanel/AccountPanel';
import App from './App';

jest.mock('@enact/webos/application', () => ({platformBack: jest.fn()}));
jest.mock('@enact/sandstone/ThemeDecorator', () => ({__esModule: true, default: (Component: React.ComponentType) => Component}));
jest.mock('@enact/sandstone/Panels', () => ({__esModule: true, default: ({children}: {children: React.ReactNode}) => <div>{children}</div>}));
// Mocked so that no view of its own registers with the Back bridge.
const mockPanel: {props: Partial<React.ComponentProps<typeof AccountPanel>>} = {props: {}};
jest.mock('../views/AccountPanel/AccountPanel', () => ({
	AccountPanel: (props: typeof mockPanel.props) => {
		mockPanel.props = props;
		return <div>accounts</div>;
	},
}));
jest.mock('../views/AppLayout', () => {
	const {useState} = jest.requireActual('react');
	const {useQuery} = jest.requireActual('@tanstack/react-query');
	const {useRepository} = jest.requireActual('../domain/RepositoryContext');
	const AppLayout = ({onOpenAccount}: {onOpenAccount: () => void}) => {
		const repository = useRepository();
		const {data} = useQuery({queryKey: ['albums'], queryFn: () => repository.getAlbums(), retry: false});
		const [isZoomed, setIsZoomed] = useState(false);
		return (
			<div>
				<button onClick={() => repository.getAlbums().catch(() => {})}>app</button>
				<button onClick={onOpenAccount}>open accounts</button>
				<button onClick={() => setIsZoomed(true)}>{isZoomed ? 'zoomed' : 'zoom'}</button>
				{data?.map(({id, albumName}: {id: string; albumName: string}) => <p key={id}>{albumName}</p>)}
			</div>
		);
	};
	return {__esModule: true, default: AppLayout};
});

beforeEach(() => localStorage.clear());

test('Back exits from a root view right after launch', () => {
	render(<App />);
	expect(screen.getByText('accounts')).toBeTruthy();

	fireEvent.keyDown(window, {key: 'GoBack', keyCode: 461});
	fireEvent.keyUp(window, {key: 'GoBack', keyCode: 461});
	expect(platformBack).toHaveBeenCalledTimes(1);
});

test('a session that ends during the visit brings the accounts back in place of the app', async () => {
	localStorage.setItem('immich_accounts', JSON.stringify({version: 2, accounts: [{id: 'a', baseUrl: 'http://a', method: 'API_KEY', apiKey: 'k', addedAt: 1}], defaultAccountId: null, lastActiveAccountId: 'a'}));
	let status = 200;
	global.fetch = jest.fn(async () => ({ok: status < 400, status, statusText: '', text: async () => '{}'})) as unknown as typeof fetch;
	jest.spyOn(console, 'error').mockImplementation(() => {});
	render(<App />);
	const app = await screen.findByText('app');
	expect(screen.queryByText('accounts')).toBeNull();

	status = 401;
	fireEvent.click(app);
	expect(await screen.findByText('accounts')).toBeTruthy();
	// The viewer and the slideshow live in the app: they would cover the accounts and keep the keys.
	expect(screen.queryByText('app')).toBeNull();
});

describe('with two accounts', () => {
	const mum = {id: 'mum', baseUrl: 'http://home', method: 'USER_CREDENTIALS', email: 'mum@x', accessToken: 'mum-1', addedAt: 1};
	const dad = {id: 'dad', baseUrl: 'http://home', method: 'USER_CREDENTIALS', email: 'dad@x', accessToken: 'dad-1', addedAt: 2};
	// What the server answers to a request, by token; nothing means it never answers.
	let answer: (path: string, token: string) => unknown;
	const openApp = async (user = {}) => {
		localStorage.setItem('immich_accounts', JSON.stringify({version: 2, accounts: [mum, dad], defaultAccountId: null, lastActiveAccountId: 'mum'}));
		answer = (path, token) => (path === '/users/me' ? user : [{id: token, albumName: `Album of ${token}`, assetCount: 1}]);
		global.fetch = jest.fn((url: string, {headers}: {headers: Record<string, string>}) => {
			const body = answer(url.replace('http://home/api', '').replace(/\?.*/, ''), (headers.Authorization ?? '').replace('Bearer ', ''));
			return body ? Promise.resolve({ok: true, status: 200, statusText: '', text: async () => JSON.stringify(body)}) : new Promise(() => {});
		}) as unknown as typeof fetch;
		render(<App />);
		await screen.findByText('Album of mum-1');
		fireEvent.click(screen.getByText('open accounts'));
	};
	const back = () => {
		fireEvent.keyDown(window, {key: 'GoBack', keyCode: 461});
		fireEvent.keyUp(window, {key: 'GoBack', keyCode: 461});
	};

	test('signing out takes the photos away before the next server answers', async () => {
		await openApp();
		answer = () => undefined;
		act(() => mockPanel.props.onRemove!('mum'));
		expect(screen.queryByText('app')).toBeNull();
		expect(mockPanel.props).toMatchObject({activeAccountId: 'dad', isSwitching: false});
		// Closing the panel waits for that server; it doesn't bring the photos back, nor exit the app.
		act(() => mockPanel.props.onCloseOverlay!());
		expect(screen.getByText('Loading…')).toBeTruthy();
		expect(screen.queryByText('app')).toBeNull();
	});

	test('signing in again to the same account starts afresh: nothing of the previous session is shown', async () => {
		await openApp();
		fireEvent.click(screen.getByText('zoom'));
		answer = (path) => (path === '/users/me' ? {} : undefined);
		await act(async () => { await mockPanel.props.onAddPairedAccount!({baseUrl: 'http://home', email: 'mum@x', accessToken: 'mum-2'}, null); });
		expect(JSON.parse(localStorage.getItem('immich_accounts')!).accounts[0]).toMatchObject({id: 'mum', accessToken: 'mum-2'});
		expect(screen.getByText('app')).toBeTruthy();
		expect(screen.queryByText('Album of mum-1')).toBeNull();
		expect(screen.queryByText('zoomed')).toBeNull();
	});

	test.each<[string, () => Promise<unknown>]>([
		['a key', () => mockPanel.props.onAddAccount!({method: AuthMethod.API_KEY, baseUrl: 'http://home', apiKey: 'k'}, 'mum')],
		['the phone', () => mockPanel.props.onAddPairedAccount!({baseUrl: 'http://home', email: 'new-address@x', accessToken: 'mum-2'}, 'mum')],
	])('signing in again with %s renews the account the panel names', async (_, signIn) => {
		await openApp({id: 'mum-id', email: 'mum@x'});
		await act(async () => { await signIn(); });
		expect(JSON.parse(localStorage.getItem('immich_accounts')!).accounts).toMatchObject([{id: 'mum', userId: 'mum-id'}, {id: 'dad'}]);
	});

	test('with no account open, closing the panel is not offered: Back exits', async () => {
		await openApp();
		expect(mockPanel.props.onCloseOverlay).toBeDefined();
		(platformBack as jest.Mock).mockClear();
		jest.spyOn(console, 'error').mockImplementation(() => {});
		answer = () => { throw new TypeError('Failed to fetch'); };
		await act(async () => mockPanel.props.onRemove!('mum'));
		expect(mockPanel.props.problem).toMatch(/Couldn't reach the server/);
		expect(mockPanel.props.onCloseOverlay).toBeUndefined();
		back();
		expect(platformBack).toHaveBeenCalledTimes(1);
	});
});
