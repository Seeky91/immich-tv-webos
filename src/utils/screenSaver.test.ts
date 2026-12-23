import {holdScreenSaver} from './screenSaver';

const bridges = window as {WebOSServiceBridge?: unknown; PalmServiceBridge?: unknown};
const call = jest.fn();
class Bridge {
	call = call;
	cancel() {}
}

beforeEach(() => call.mockClear());
afterEach(() => {
	delete bridges.WebOSServiceBridge;
	delete bridges.PalmServiceBridge;
});

test.each(['WebOSServiceBridge', 'PalmServiceBridge'] as const)('asks the TV to hold its screen saver with %s alone', (name) => {
	bridges[name] = Bridge;
	const release = holdScreenSaver();
	expect(call).toHaveBeenCalledWith('luna://com.webos.service.tvpower/power/registerScreenSaverRequest', expect.any(String));
	release();
});

test('does nothing in a desktop browser', () => {
	holdScreenSaver()();
	expect(call).not.toHaveBeenCalled();
});
