import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react';
import {platformBack} from '@enact/webos/application';
import App from './App';

jest.mock('@enact/webos/application', () => ({platformBack: jest.fn()}));
jest.mock('@enact/sandstone/ThemeDecorator', () => ({__esModule: true, default: (Component: React.ComponentType) => Component}));
jest.mock('@enact/sandstone/Panels', () => ({__esModule: true, default: ({children}: {children: React.ReactNode}) => <div>{children}</div>}));
// Mocked so that no view of its own registers with the Back bridge.
jest.mock('../views/AccountPanel/AccountPanel', () => ({AccountPanel: () => <div>accounts</div>}));
jest.mock('../views/AppLayout', () => ({__esModule: true, default: () => <div>app</div>}));

test('Back exits from a root view right after launch', () => {
	render(<App />);
	expect(screen.getByText('accounts')).toBeTruthy();

	fireEvent.keyDown(window, {key: 'GoBack', keyCode: 461});
	fireEvent.keyUp(window, {key: 'GoBack', keyCode: 461});
	expect(platformBack).toHaveBeenCalledTimes(1);
});
