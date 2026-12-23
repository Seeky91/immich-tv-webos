import {createPairingDriver} from './createPairingDriver';
import {HttpPairingDriver} from './HttpPairingDriver';
import {LunaPairingDriver} from './LunaPairingDriver';

const bridges = window as {WebOSServiceBridge?: unknown; PalmServiceBridge?: unknown};

afterEach(() => {
	delete bridges.WebOSServiceBridge;
	delete bridges.PalmServiceBridge;
});

test.each(['WebOSServiceBridge', 'PalmServiceBridge'] as const)('goes through the TV service with %s alone', (name) => {
	bridges[name] = function Bridge() {};
	expect(createPairingDriver()).toBeInstanceOf(LunaPairingDriver);
});

test('a desktop browser gets the development service', () => {
	expect(createPairingDriver()).toBeInstanceOf(HttpPairingDriver);
});
