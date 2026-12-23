interface BridgeWindow {
	WebOSServiceBridge?: unknown;
	PalmServiceBridge?: unknown;
}

// Same lookup as Enact's LS2Request, the transport behind every Luna call: webOS 4.4 and older
// only have the legacy PalmServiceBridge.
export function hasServiceBridge(): boolean {
	const {WebOSServiceBridge, PalmServiceBridge} = window as BridgeWindow;
	return typeof (WebOSServiceBridge ?? PalmServiceBridge) === 'function';
}
