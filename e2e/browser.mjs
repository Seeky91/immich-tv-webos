// Runs one version of Chromium in a container, and connects to it over the DevTools protocol.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {installProbe} from './probe.mjs';

const run = promisify(execFile);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// A container outlives a runner that was killed: it then stops by itself.
const CONTAINER_LIFETIME_S = 900;
const START_TIMEOUT_MS = 20 * 1000;
const ANSWER_TIMEOUT_MS = 15 * 1000;

function chromeCommand(version, port) {
	const flags = ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--no-first-run', '--autoplay-policy=no-user-gesture-required', '--user-data-dir=/tmp/profile', '--window-size=1920,1080', '--remote-allow-origins=*', `--remote-debugging-port=${port}`];
	if (version >= 59) return ['timeout', CONTAINER_LIFETIME_S, 'google-chrome', '--headless', ...flags, 'about:blank'];
	// Older versions have no headless mode. The screen is larger than the window: its pointer, parked in the
	// middle, would otherwise take the focus. The display number is shared by the containers of the host's network.
	const script = `Xvfb :${port} -screen 0 4200x2400x24 -nolisten tcp & sleep 1; DISPLAY=:${port} exec google-chrome ${flags.join(' ')} about:blank`;
	return ['timeout', CONTAINER_LIFETIME_S, 'sh', '-c', script];
}

/** `start` answers once the browser takes orders; `stop` removes the container, whatever state it is in. */
export function createBrowser(version, port, dockerArgs = []) {
	const name = `immich-tv-e2e-${process.pid}-${version}`;
	let created = null;
	return {
		async start() {
			const [entrypoint, ...command] = chromeCommand(version, port);
			created = run('docker', ['run', '--detach', '--rm', '--name', name, '--network', 'host', '--shm-size', '1g', ...dockerArgs, '--entrypoint', entrypoint, `selenoid/chrome:${version}.0`, ...command.map(String)]);
			await created;
			const deadline = Date.now() + START_TIMEOUT_MS;
			while (Date.now() < deadline) {
				const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json(), () => []);
				const page = targets.find(({type}) => type === 'page');
				if (page) return connect(page.webSocketDebuggerUrl);
				await sleep(100);
			}
			throw new Error(`Chromium ${version} did not start`);
		},
		async stop() {
			// Interrupted while Docker was still creating it: there is nothing to remove yet.
			await created?.catch(() => {});
			await run('docker', ['rm', '--force', name]).catch(() => {});
		},
	};
}

async function connect(url) {
	const socket = new WebSocket(url);
	const pending = new Map();
	let lastId = 0;
	await new Promise((resolve, reject) => {
		socket.addEventListener('open', resolve, {once: true});
		socket.addEventListener('error', () => reject(new Error('No connection to the browser')), {once: true});
	});
	socket.addEventListener('message', ({data}) => {
		const {id, error, result} = JSON.parse(data);
		if (!pending.has(id)) return;
		const {resolve, reject, timer} = pending.get(id);
		clearTimeout(timer);
		pending.delete(id);
		if (error) reject(new Error(error.message));
		else resolve(result);
	});
	socket.addEventListener('close', () => pending.forEach(({reject}) => reject(new Error('The browser is gone'))));
	const send = (method, params = {}) =>
		new Promise((resolve, reject) => {
			const id = ++lastId;
			const timer = setTimeout(() => {
				pending.delete(id);
				reject(new Error('The page no longer answers'));
			}, ANSWER_TIMEOUT_MS);
			pending.set(id, {resolve, reject, timer});
			socket.send(JSON.stringify({id, method, params}));
		});

	await send('Page.enable');
	// fitWindow: required by Chromium 53, ignored since.
	await send('Emulation.setDeviceMetricsOverride', {width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false, fitWindow: false});
	const source = `(${installProbe})()`;
	await send('Page.addScriptToEvaluateOnNewDocument', {source}).catch(() => send('Page.addScriptToEvaluateOnLoad', {scriptSource: source}));
	return send;
}
