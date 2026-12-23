import {hasServiceBridge} from './serviceBridge';

const bridges = window as {WebOSServiceBridge?: unknown; PalmServiceBridge?: unknown};

afterEach(() => {
	delete bridges.WebOSServiceBridge;
	delete bridges.PalmServiceBridge;
});

test('no bridge in a desktop browser', () => {
	expect(hasServiceBridge()).toBe(false);
});

test.each(['WebOSServiceBridge', 'PalmServiceBridge'] as const)('%s alone is enough (webOS 4.4 only has the legacy one)', (name) => {
	bridges[name] = function Bridge() {};
	expect(hasServiceBridge()).toBe(true);
});
