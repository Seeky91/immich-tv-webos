import React, {useState} from 'react';
import {act, render, screen, fireEvent} from '@testing-library/react';
import Spotlight from '@enact/spotlight';
import {spottableClass} from '@enact/spotlight/Spottable';
import {AuthMethod} from '../../api/types';
import type {Account} from '../../utils/accountsStore';
import {AccountPanel} from './AccountPanel';

// Sandstone primitives don't work in jsdom — mock them.
jest.mock('@enact/sandstone/Input', () => ({
	__esModule: true,
	default: ({value, onChange, placeholder, disabled, autoFocus, type}: any) => (
		<input
			value={value ?? ''}
			placeholder={placeholder}
			disabled={disabled}
			autoFocus={autoFocus}
			type={type}
			onChange={e => onChange?.({value: e.target.value})}
		/>
	),
}));

jest.mock('@enact/sandstone/Button', () => ({
	__esModule: true,
	default: ({children, onClick, disabled, spotlightId, 'aria-label': ariaLabel}: any) => (
		<button className="spottable" data-spotlight-id={spotlightId} onClick={onClick} disabled={disabled} aria-label={ariaLabel}>
			{children}
		</button>
	),
}));

jest.mock('@enact/sandstone/TabLayout', () => {
	// eslint-disable-next-line @typescript-eslint/no-require-imports
	const ReactLib = require('react');
	const TabLayoutMock = ({children, index = 0}: any) => {
		const tabs = ReactLib.Children.toArray(children);
		const [active, setActive] = ReactLib.useState(index);
		return (
			<div>
				<div role="tablist">
					{tabs.map((tab: any, i: number) => (
						<button key={i} role="tab" onClick={() => setActive(i)}>
							{tab.props.title}
						</button>
					))}
				</div>
				{tabs[active]}
			</div>
		);
	};
	const Tab = ({children}: any) => <div>{children}</div>;
	return {__esModule: true, default: TabLayoutMock, Tab};
});

jest.mock('@enact/sandstone/BodyText', () => ({
	BodyText: ({children}: any) => <p>{children}</p>,
}));

jest.mock('@enact/sandstone/Icon', () => ({
	__esModule: true,
	default: ({children}: any) => <i>{children}</i>,
}));

const acc: Account = {
	id: 'a',
	baseUrl: 'http://x',
	method: AuthMethod.USER_CREDENTIALS,
	email: 'me@example.com',
	addedAt: 1,
};

const noopHandlers = {
	onSwitch: () => {},
	onSetDefault: () => {},
	onRemove: () => {},
	onAddAccount: async () => ({success: true as const}),
	onFormChange: () => {},
	onCloseOverlay: () => {},
};

describe('AccountPanel', () => {
	afterEach(() => jest.restoreAllMocks());

	test('temporarily leaves pointer mode to focus the overlay when opened with the Magic Remote cursor', () => {
		jest.spyOn(Spotlight, 'getPointerMode').mockReturnValueOnce(true);
		const setPointerMode = jest.spyOn(Spotlight, 'setPointerMode');
		const focus = jest.spyOn(Spotlight, 'focus');

		render(
			<AccountPanel
				mode="overlay"
				accounts={[acc]}
				activeAccountId="a"
				defaultAccountId={null}
				{...noopHandlers}
			/>,
		);

		expect(setPointerMode).toHaveBeenNthCalledWith(1, false);
		expect(focus).toHaveBeenCalledWith('account-overlay');
		expect(setPointerMode).toHaveBeenNthCalledWith(2, true);
	});

	test('recaptures escaped focus before Spotlight handles a directional key', () => {
		const setPointerMode = jest.spyOn(Spotlight, 'setPointerMode');
		const focus = jest.spyOn(Spotlight, 'focus');

		render(
			<AccountPanel
				mode="overlay"
				accounts={[acc]}
				activeAccountId="a"
				defaultAccountId={null}
				{...noopHandlers}
			/>,
		);

		setPointerMode.mockClear();
		focus.mockClear();
		(document.activeElement as HTMLElement).blur();
		fireEvent.keyDown(window, {keyCode: 39});

		expect(setPointerMode).toHaveBeenCalledWith(false);
		expect(focus).toHaveBeenCalledWith('account-overlay');
	});

	test('keeps dead-space pointer movement from clearing modal focus', () => {
		const onWindowMouseMove = jest.fn();
		window.addEventListener('mousemove', onWindowMouseMove);

		render(
			<AccountPanel
				mode="overlay"
				accounts={[acc]}
				activeAccountId="a"
				defaultAccountId={null}
				{...noopHandlers}
			/>,
		);

		const overlay = document.querySelector('[data-spotlight-id="account-overlay"]')!;
		fireEvent.mouseMove(overlay, {clientX: 1, clientY: 1});
		expect(onWindowMouseMove).not.toHaveBeenCalled();

		const card = screen.getByText('me@example.com').closest('[role="button"]')!;
		fireEvent.mouseMove(card, {clientX: 2, clientY: 2});
		expect(onWindowMouseMove).toHaveBeenCalledTimes(1);

		window.removeEventListener('mousemove', onWindowMouseMove);
	});

	test('first-launch shows the welcome screen', () => {
		render(
			<AccountPanel
				mode="first-launch"
				accounts={[]}
				activeAccountId={null}
				defaultAccountId={null}
				{...noopHandlers}
			/>,
		);
		expect(screen.getByText(/Welcome to Immich/i)).toBeTruthy();

		// It may have taken the place of the last account under a double OK.
		const elapsed = performance.now();
		fireEvent.click(screen.getByRole('button', {name: 'Add account'}));
		expect(screen.queryByRole('button', {name: 'Connect'})).toBeNull();
		jest.spyOn(performance, 'now').mockReturnValue(elapsed + 1000);
		fireEvent.click(screen.getByRole('button', {name: 'Add account'}));
		expect(screen.getByRole('button', {name: 'Connect'})).toBeTruthy();
	});

	test('overlay grid shows cards + add', () => {
		render(
			<AccountPanel
				mode="overlay"
				accounts={[acc]}
				activeAccountId="a"
				defaultAccountId={null}
				{...noopHandlers}
			/>,
		);
		expect(screen.getByRole('dialog').getAttribute('aria-modal')).toBe('true');
		expect(screen.getByText('me@example.com')).toBeTruthy();
		expect(screen.getByText(/Add account/i)).toBeTruthy();
	});

	test('clicking Add tile swaps to the form view', () => {
		render(
			<AccountPanel
				mode="overlay"
				accounts={[acc]}
				activeAccountId="a"
				defaultAccountId={null}
				{...noopHandlers}
			/>,
		);
		fireEvent.click(screen.getByText(/Add account/i).closest('[role="button"]')!);
		expect(screen.getByRole('button', {name: /Connect/i})).toBeTruthy();
	});

	test('form Back returns to grid when accounts.length >= 1', () => {
		render(
			<AccountPanel
				mode="overlay"
				accounts={[acc]}
				activeAccountId="a"
				defaultAccountId={null}
				{...noopHandlers}
			/>,
		);
		fireEvent.click(screen.getByText(/Add account/i).closest('[role="button"]')!);
		fireEvent.click(screen.getByRole('button', {name: /Back/i}));
		expect(screen.queryByRole('button', {name: /Connect/i})).toBeNull();
	});

	test.each<[string, 'overlay' | 'first-launch', (view: ReturnType<typeof render>) => void]>([
		['the Back button', 'overlay', () => fireEvent.click(screen.getByRole('button', {name: /Back/i}))],
		['the Back key', 'overlay', () => fireEvent.keyDown(window, {keyCode: 461})],
		['the Back key at first launch', 'first-launch', () => fireEvent.keyDown(window, {keyCode: 461})],
		['the panel closing', 'overlay', ({unmount}) => unmount()],
	])('opening the form is told, and leaving it by %s', (_, mode, leave) => {
		const onFormChange = jest.fn();
		const props = {mode, activeAccountId: 'a', defaultAccountId: null, ...noopHandlers, onFormChange};
		const view = render(<AccountPanel {...props} accounts={mode === 'overlay' ? [acc] : []} />);
		const elapsed = performance.now();
		jest.spyOn(performance, 'now').mockReturnValue(elapsed + 1000);
		expect(onFormChange).not.toHaveBeenCalled();
		fireEvent.click(screen.getByText('Add account'));
		screen.getByRole('button', {name: 'Connect'});
		expect(onFormChange).toHaveBeenCalledTimes(1);
		leave(view);
		expect(onFormChange).toHaveBeenCalledTimes(2);
	});

	test('Back key on overlay grid closes the overlay (webOS 10 keyCode 1536)', () => {
		const onCloseOverlay = jest.fn();
		render(
			<AccountPanel
				mode="overlay"
				accounts={[acc]}
				activeAccountId="a"
				defaultAccountId={null}
				{...noopHandlers}
				onCloseOverlay={onCloseOverlay}
			/>,
		);
		fireEvent.keyDown(window, {keyCode: 1536});
		expect(onCloseOverlay).toHaveBeenCalledTimes(1);
	});

	test('Back key on overlay form returns to grid (no overlay close)', () => {
		const onCloseOverlay = jest.fn();
		render(
			<AccountPanel
				mode="overlay"
				accounts={[acc]}
				activeAccountId="a"
				defaultAccountId={null}
				{...noopHandlers}
				onCloseOverlay={onCloseOverlay}
			/>,
		);
		fireEvent.click(screen.getByText(/Add account/i).closest('[role="button"]')!);
		screen.getByRole('button', {name: /Connect/i});
		fireEvent.keyDown(window, {keyCode: 1536});
		expect(screen.queryByRole('button', {name: /Connect/i})).toBeNull();
		expect(onCloseOverlay).not.toHaveBeenCalled();
	});

	test('Backspace (keyCode 8) inside an input does NOT trigger back (typing must work)', () => {
		const onCloseOverlay = jest.fn();
		render(
			<AccountPanel
				mode="overlay"
				accounts={[acc]}
				activeAccountId="a"
				defaultAccountId={null}
				{...noopHandlers}
				onCloseOverlay={onCloseOverlay}
			/>,
		);
		fireEvent.click(screen.getByText(/Add account/i).closest('[role="button"]')!);
		screen.getByRole('button', {name: /Connect/i});

		// Backspace originating from a real input must be left alone so the native
		// editor deletes a character. Some webOS firmwares re-map Back to keyCode 8
		// — that fallback should only fire when focus is on a non-editable element.
		const urlInput = screen.getByPlaceholderText('http(s)://…');
		fireEvent.keyDown(urlInput, {keyCode: 8});

		// Still on the form, overlay not closed
		screen.getByRole('button', {name: /Connect/i});
		expect(onCloseOverlay).not.toHaveBeenCalled();
	});

	test('Backspace (keyCode 8) targeting <body> while an input is focused does NOT trigger back (webOS virtual-keyboard quirk)', () => {
		const onCloseOverlay = jest.fn();
		render(
			<AccountPanel
				mode="overlay"
				accounts={[acc]}
				activeAccountId="a"
				defaultAccountId={null}
				{...noopHandlers}
				onCloseOverlay={onCloseOverlay}
			/>,
		);
		fireEvent.click(screen.getByText(/Add account/i).closest('[role="button"]')!);
		screen.getByRole('button', {name: /Connect/i});

		// On a real TV the virtual keyboard's Backspace arrives as a keyCode-8 keydown whose
		// target is <body>, not the focused <input> (Sandstone types into an <input> in a
		// FloatingLayer popup). Reproduce that mismatch: focus the field, dispatch from body.
		// The capture handler must still detect we're editing text via document.activeElement.
		const urlInput = screen.getByPlaceholderText('http(s)://…');
		urlInput.focus();
		expect(document.activeElement).toBe(urlInput);
		fireEvent.keyDown(document.body, {keyCode: 8});

		// Still on the form, not kicked back to the grid
		screen.getByRole('button', {name: /Connect/i});
		expect(onCloseOverlay).not.toHaveBeenCalled();
	});

	describe('when the active account does not open', () => {
		const down = "Couldn't reach the server.";
		const renderPanel = (props: Partial<React.ComponentProps<typeof AccountPanel>>) =>
			render(
				<AccountPanel
					mode="overlay"
					accounts={[acc]}
					activeAccountId="a"
					defaultAccountId={null}
					{...noopHandlers}
					{...props}
				/>,
			);
		const card = () => screen.getByText('me@example.com').closest('[role="button"]')!;

		test('says why and tries again, from the button as from its card', () => {
			const onSwitch = jest.fn();
			renderPanel({problem: down, onSwitch});
			expect(screen.getByText(down, {exact: false})).toBeTruthy();
			fireEvent.click(screen.getByRole('button', {name: 'Try again'}));
			fireEvent.click(card());
			expect(onSwitch.mock.calls).toEqual([['a'], ['a']]);
		});

		test('refused session: signing in again starts from the address and email of the account', () => {
			const onSwitch = jest.fn();
			renderPanel({problem: 'Your session has ended.', isRefused: true, onSwitch});
			fireEvent.click(screen.getByRole('button', {name: 'Sign in again'}));
			expect(screen.getByDisplayValue('http://x')).toBeTruthy();
			expect(screen.getByDisplayValue('me@example.com')).toBeTruthy();
			expect(onSwitch).not.toHaveBeenCalled();
		});

		test('refused session: the stored one can be tried again, for a refusal that was not from Immich', () => {
			const onSwitch = jest.fn();
			renderPanel({problem: 'Your session has ended.', isRefused: true, onSwitch});
			fireEvent.click(screen.getByRole('button', {name: 'Try again'}));
			expect(onSwitch.mock.calls).toEqual([['a']]);
			expect(screen.getAllByRole('button', {name: /again/})).toHaveLength(2);
		});

		test('adding another account does not start from that email', () => {
			renderPanel({problem: 'Your session has ended.', isRefused: true});
			fireEvent.click(screen.getByText(/Add account/i).closest('[role="button"]')!);
			expect(screen.getByDisplayValue('http://x')).toBeTruthy();
			expect(screen.queryByDisplayValue('me@example.com')).toBeNull();
		});

		test.each([
			['without phone sign-in', undefined],
			['with phone sign-in', {start: jest.fn(), status: jest.fn(), cancel: jest.fn()}],
		])('refused API key: opens on the API Key tab, %s', (_, pairingDriver) => {
			const key: Account = {id: 'a', baseUrl: 'http://x', method: AuthMethod.API_KEY, apiKey: 'k', addedAt: 1};
			renderPanel({accounts: [key], problem: 'Key refused.', isRefused: true, pairingDriver, onAddPairedAccount: async () => ({success: true})});
			fireEvent.click(screen.getByRole('button', {name: 'Enter a new key'}));
			expect(screen.getByPlaceholderText('API Key')).toBeTruthy();
		});

		test('only the form opened for the account says which one it renews', () => {
			const key: Account = {id: 'a', baseUrl: 'http://x', method: AuthMethod.API_KEY, apiKey: 'k', addedAt: 1};
			const onAddAccount = jest.fn(async () => ({success: false as const, errorMessage: 'no'}));
			renderPanel({accounts: [key], problem: 'Key refused.', isRefused: true, onAddAccount});
			const submitKey = () => {
				fireEvent.click(screen.getByRole('tab', {name: 'API Key'}));
				fireEvent.change(screen.getByPlaceholderText('API Key'), {target: {value: 'new'}});
				fireEvent.click(screen.getByRole('button', {name: 'Connect'}));
			};
			const payload = {method: AuthMethod.API_KEY, baseUrl: 'http://x', apiKey: 'new'};
			fireEvent.click(screen.getByRole('button', {name: 'Enter a new key'}));
			submitKey();
			expect(onAddAccount).toHaveBeenLastCalledWith(payload, 'a');
			fireEvent.keyDown(window, {keyCode: 461});
			fireEvent.click(screen.getByText(/Add account/i).closest('[role="button"]')!);
			submitKey();
			expect(onAddAccount).toHaveBeenLastCalledWith(payload, null);
		});

		test('so does the phone sign-in started from it', async () => {
			jest.useFakeTimers();
			const result = {baseUrl: 'http://x', email: 'me@example.com', accessToken: 'new'};
			const pairingDriver = {
				start: async () => ({url: 'http://tv', code: '1234'}),
				status: async () => ({state: 'approved' as const, result}),
				cancel: async () => {},
			};
			const onAddPairedAccount = jest.fn(async () => ({success: true as const}));
			renderPanel({problem: 'Your session has ended.', isRefused: true, pairingDriver, onAddPairedAccount});
			fireEvent.click(screen.getByRole('button', {name: 'Sign in again'}));
			fireEvent.click(screen.getByRole('tab', {name: 'Phone'}));
			await act(async () => { await jest.advanceTimersByTimeAsync(10000); });
			jest.useRealTimers();
			expect(onAddPairedAccount).toHaveBeenCalledWith(result, 'a');
		});
	});

	test('the card of the account on screen is a way back while another one is being opened', () => {
		const onSwitch = jest.fn();
		const props = {mode: 'overlay' as const, accounts: [acc], activeAccountId: 'a', defaultAccountId: null, ...noopHandlers, onSwitch};
		const {rerender} = render(<AccountPanel {...props} />);
		const card = screen.getByText('me@example.com').closest('[role="button"]')!;
		fireEvent.click(card);
		expect(onSwitch).not.toHaveBeenCalled();
		rerender(<AccountPanel {...props} isSwitching />);
		fireEvent.click(card);
		expect(onSwitch).toHaveBeenCalledWith('a');
	});

	describe('removing an account', () => {
		const other: Account = {id: 'b', baseUrl: 'http://y', method: AuthMethod.USER_CREDENTIALS, email: 'you@example.com', addedAt: 2};
		const renderPanel = () => {
			const onRemove = jest.fn();
			const onCloseOverlay = jest.fn();
			render(
				<AccountPanel
					mode="overlay"
					accounts={[acc, other]}
					activeAccountId="a"
					defaultAccountId={null}
					{...noopHandlers}
					onRemove={onRemove}
					onCloseOverlay={onCloseOverlay}
				/>,
			);
			return {onRemove, onCloseOverlay};
		};
		const button = (name: string) => screen.getByRole('button', {name});
		const focusCard = (email: string) => fireEvent.focus(screen.getByText(email).closest('[role="button"]')!);

		test('asks first, with the focus on Cancel', () => {
			const focus = jest.spyOn(Spotlight, 'focus');
			const {onRemove} = renderPanel();
			fireEvent.click(button('Sign out'));
			expect(onRemove).not.toHaveBeenCalled();
			expect(screen.getByText('Sign out of me@example.com?')).toBeTruthy();
			expect(focus).toHaveBeenLastCalledWith('account-remove-cancel');

			fireEvent.click(button('Cancel'));
			expect(onRemove).not.toHaveBeenCalled();
			expect(focus).toHaveBeenLastCalledWith('account-remove');

			fireEvent.click(button('Sign out'));
			fireEvent.click(button('Sign out'));
			expect(onRemove.mock.calls).toEqual([['a']]);
		});

		test('then puts the focus where a second OK does nothing: on the account that opens next', () => {
			const focus = jest.spyOn(Spotlight, 'focus');
			const props = {mode: 'overlay' as const, defaultAccountId: null, ...noopHandlers, onSwitch: jest.fn()};
			const Panel = () => {
				const [accounts, setAccounts] = useState([acc, other]);
				const activeAccountId = accounts[0]!.id;
				const problem = activeAccountId === 'b' ? 'Down.' : undefined;
				return <AccountPanel {...props} accounts={accounts} activeAccountId={activeAccountId} problem={problem} onRemove={() => setAccounts([other])} />;
			};
			render(<Panel />);
			const now = jest.spyOn(performance, 'now').mockReturnValue(5000);
			fireEvent.click(button('Sign out'));
			fireEvent.click(button('Sign out'));
			expect(focus).toHaveBeenLastCalledWith('account-active');
			const next = document.querySelector('[data-spotlight-id="account-active"]')!;
			expect(next.textContent).toContain('you@example.com');
			now.mockReturnValue(5300);
			fireEvent.click(next);
			fireEvent.click(screen.getByText('Add account').closest('[role="button"]')!);
			expect(props.onSwitch).not.toHaveBeenCalled();
			expect(screen.queryByRole('button', {name: 'Connect'})).toBeNull();
			now.mockReturnValue(6000);
			fireEvent.click(next);
			expect(props.onSwitch).toHaveBeenCalledWith('b');
		});

		test('shows which card the question is about', () => {
			renderPanel();
			const dimmed = () => ['me@example.com', 'you@example.com', 'Add account'].filter(text => screen.getByText(text).closest('.dimmed'));
			focusCard('you@example.com');
			expect(dimmed()).toEqual([]);
			fireEvent.click(button('Remove'));
			expect(dimmed()).toEqual(['me@example.com', 'Add account']);
			fireEvent.click(button('Cancel'));
			expect(dimmed()).toEqual([]);
		});

		test('Back answers no and leaves the panel open', () => {
			const {onRemove, onCloseOverlay} = renderPanel();
			fireEvent.click(button('Sign out'));
			fireEvent.keyDown(window, {keyCode: 461});
			expect(screen.queryByRole('button', {name: 'Cancel'})).toBeNull();
			expect(onRemove).not.toHaveBeenCalled();
			expect(onCloseOverlay).not.toHaveBeenCalled();
			fireEvent.keyDown(window, {keyCode: 461});
			expect(onCloseOverlay).toHaveBeenCalledTimes(1);
		});

		test('moving to a card drops the question', () => {
			const {onRemove} = renderPanel();
			fireEvent.click(button('Sign out'));
			focusCard('you@example.com');
			expect(screen.queryByRole('button', {name: 'Cancel'})).toBeNull();
			fireEvent.click(button('Remove'));
			expect(screen.getByText('Remove you@example.com?')).toBeTruthy();
			fireEvent.click(button('Remove'));
			expect(onRemove.mock.calls).toEqual([['b']]);
		});
	});
});

test('gives the focus back to the control that opened it', () => {
	const Page = ({isOpen}: {isOpen: boolean}) => (
		<>
			<button className={spottableClass}>opener</button>
			{isOpen && <AccountPanel mode="overlay" accounts={[acc]} activeAccountId="a" defaultAccountId={null} {...noopHandlers} />}
		</>
	);
	// With the real Spotlight, which the tests above do without.
	Spotlight.initialize({selector: `.${spottableClass}`, restrict: 'none'});
	const {rerender} = render(<Page isOpen={false} />);
	const opener = screen.getByText('opener');
	Spotlight.focus(opener as never);
	rerender(<Page isOpen />);
	expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
	rerender(<Page isOpen={false} />);
	expect(document.activeElement).toBe(opener);
	Spotlight.terminate();
});

test('once the last account is removed, the focus is on what adds one', () => {
	Spotlight.initialize({selector: `.${spottableClass}`, restrict: 'none'});
	const {rerender} = render(<AccountPanel key="over the app" mode="overlay" accounts={[acc]} activeAccountId="a" defaultAccountId={null} {...noopHandlers} />);
	expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
	rerender(<AccountPanel key="alone" mode="first-launch" accounts={[]} activeAccountId={null} defaultAccountId={null} {...noopHandlers} />);
	expect(document.activeElement).toBe(screen.getByRole('button', {name: 'Add account'}));
	Spotlight.terminate();
});
