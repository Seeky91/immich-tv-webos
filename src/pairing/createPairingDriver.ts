import {LunaPairingDriver} from './LunaPairingDriver';
import {HttpPairingDriver} from './HttpPairingDriver';
import {hasServiceBridge} from '../utils/serviceBridge';
import type {PairingDriver} from './types';

const DEV_SERVICE_BASE = 'http://127.0.0.1:8788';

// Returns null when no pairing transport exists (e.g. production build opened
// in a plain browser): the Phone tab is simply not offered.
export function createPairingDriver(): PairingDriver | null {
	if (hasServiceBridge()) return new LunaPairingDriver();
	if (process.env.NODE_ENV !== 'production') return new HttpPairingDriver(DEV_SERVICE_BASE);
	return null;
}
