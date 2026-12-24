// npm run e2e -- [53 68 79 120] [v2 v3 v4] [part of a journey's name…]
import {existsSync, mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createBrowser} from './browser.mjs';
import {journeys} from './journeys.mjs';
import {changes} from './library.mjs';
import {createRemote} from './remote.mjs';
import {startServer} from './server.mjs';

// The Chromium of webOS 4, 5, 6 and 10, each with a version of Immich, so that a full run covers them all.
const IMMICH_BY_CHROMIUM = {53: 2, 68: 3, 79: 4, 120: 4};

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = process.env.E2E_DIST ?? `${root}dist`;
const port = Number(process.env.E2E_PORT ?? 9550);
const dockerArgs = process.env.E2E_DOCKER_ARGS?.split(' ') ?? [];

const args = process.argv.slice(2);
const chromiums = args.filter((arg) => arg in IMMICH_BY_CHROMIUM).map(Number);
const immich = Number(args.find((arg) => /^v[234]$/.test(arg))?.slice(1)) || null;
const filters = args.filter((arg) => !(arg in IMMICH_BY_CHROMIUM) && !/^v[234]$/.test(arg));
const names = Object.keys(journeys).filter((name) => !filters.length || filters.some((filter) => name.toLowerCase().includes(filter.toLowerCase())));

const seconds = (since) => `${((Date.now() - since) / 1000).toFixed(1)} s`;

function fail(message) {
	console.error(message);
	process.exit(2);
}

if (!existsSync(`${dist}/index.html`)) fail(`No app in ${dist}: run npm run pack-p first.`);
if (typeof WebSocket === 'undefined') fail('Node has no WebSocket: use npm run e2e, or node --experimental-websocket on Node 20.');
if (!names.length) fail(`No such journey. There are: ${Object.keys(journeys).join(', ')}.`);

let release = async () => {};
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => void release().then(() => process.exit(130)));

async function play(name, tv, server) {
	server.problems.length = 0;
	server.asked.length = 0;
	server.delays.clear();
	server.outages.clear();
	changes.undo();
	await journeys[name](tv, server);
	const problems = [...(await tv.errors()).map((error) => `uncaught error in the app: ${error}`), ...server.problems];
	if (problems.length) throw new Error(problems.join('\n'));
}

async function runOn(chromium, version) {
	console.log(`Chromium ${chromium}, Immich v${version}`);
	const start = Date.now();
	const server = await startServer({dist, port, version});
	const browser = createBrowser(chromium, port + 2, dockerArgs);
	release = async () => {
		await browser.stop();
		server.close();
	};
	let failures = 0;
	try {
		const tv = createRemote(await browser.start(), server);
		for (const name of names) {
			const journeyStart = Date.now();
			try {
				await play(name, tv, server);
				console.log(`  ok    ${name} (${seconds(journeyStart)})`);
			} catch (error) {
				failures++;
				const screenshot = `${root}build/e2e/${chromium}-${name.replace(/\W+/g, '-')}.png`;
				mkdirSync(`${root}build/e2e`, {recursive: true});
				const details = await tv.report(screenshot).catch((reportError) => [`no report: ${reportError.message}`]);
				console.log([`  FAIL  ${name} (${seconds(journeyStart)})`, ...error.message.split('\n'), ...details].join('\n        '));
			}
		}
	} finally {
		await release();
	}
	console.log(`  ${names.length - failures} of ${names.length} journeys passed in ${seconds(start)}\n`);
	return failures;
}

for (const chromium of chromiums.length ? chromiums : Object.keys(IMMICH_BY_CHROMIUM).map(Number)) {
	const failures = await runOn(chromium, immich ?? IMMICH_BY_CHROMIUM[chromium]).catch((error) => fail(error.code ? error.message : error.stack));
	if (failures) process.exitCode = 1;
}
