import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {platformBack} from '@enact/webos/application';
import App from './App';

jest.mock('@enact/webos/application', () => ({platformBack: jest.fn()}));
jest.mock('@enact/sandstone/ThemeDecorator', () => ({__esModule: true, default: (Component: React.ComponentType) => Component}));
jest.mock('@enact/sandstone/Panels', () => ({__esModule: true, default: ({children}: {children: React.ReactNode}) => <div>{children}</div>}));
// Mocked so that no view of its own registers with the Back bridge.
jest.mock('../views/AccountPanel/AccountPanel', () => ({AccountPanel: () => <div>accounts</div>}));
jest.mock('../views/AppLayout', () => {
	const {useRepository} = jest.requireActual('../domain/RepositoryContext');
	const AppLayout = () => {
		const repository = useRepository();
		return <button onClick={() => repository.getAlbums().catch(() => {})}>app</button>;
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
	await act(async () => { fireEvent.click(app); });
	expect(screen.getByText('accounts')).toBeTruthy();
	// The viewer and the slideshow live in the app: they would cover the accounts and keep the keys.
	expect(screen.queryByText('app')).toBeNull();
});
