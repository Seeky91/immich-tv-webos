// The TV as a journey sees it: a remote to press, a screen to look at.
import {Buffer} from 'node:buffer';
import {writeFile} from 'node:fs/promises';
import {isDeepStrictEqual} from 'node:util';

const EXPECT_TIMEOUT_MS = 6000;
const POLL_MS = 40;
const KEY_GAP_MS = 60;
const HELD_KEY_MS = 80;
const MAX_STEPS = 40;
// Enact shows a tooltip half a second after the focus.
const TOOLTIP_MS = 900;

const KEYS = {
	left: [37, 'ArrowLeft'],
	up: [38, 'ArrowUp'],
	right: [39, 'ArrowRight'],
	down: [40, 'ArrowDown'],
	ok: [13, 'Enter'],
	back: [461, 'GoBack'],
	play: [415, 'MediaPlay'],
	pause: [19, 'Pause'],
	rewind: [412, 'MediaRewind'],
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const describeFocus = (focus) => (focus ? `${focus.photo === null ? `"${focus.label}" (${focus.role})` : `photo ${focus.photo}`}${focus.isVisible ? '' : ', off screen'}` : 'nothing');

// The keys that lead from one box to another, the most promising first.
function directions(from, to, isVerticalFirst) {
	if (!from) return ['down', 'right', 'left', 'up'];
	const middle = (box) => [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
	const [[fromX, fromY], [toX, toY]] = [middle(from), middle(to)];
	const horizontal = toX > fromX ? ['right', 'left'] : ['left', 'right'];
	const vertical = toY > fromY ? ['down', 'up'] : ['up', 'down'];
	const isAligned = (start, end) => from[start] < to[end] && to[start] < from[end];
	const isVertical = isAligned('left', 'right') || (isVerticalFirst && !isAligned('top', 'bottom'));
	const [main, other] = isVertical ? [vertical, horizontal] : [horizontal, vertical];
	return [main[0], other[0], other[1], main[1]];
}

export function createRemote(send, {appUrl}) {
	const trail = [];

	const evaluate = async (expression) => {
		const {result, exceptionDetails} = await send('Runtime.evaluate', {expression, returnByValue: true});
		if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
		return result.value;
	};
	const look = (what, ...args) => evaluate(`window.__probe.${what}(${args.map((arg) => JSON.stringify(arg)).join(', ')})`);

	const sendKey = (eventType, name, extra) => {
		const [code, key] = KEYS[name];
		return send('Input.dispatchKeyEvent', {type: eventType, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code, key, code: key, ...extra});
	};
	const keyDown = async (name, autoRepeat = false) => {
		await sendKey('rawKeyDown', name, {autoRepeat});
		// Enact's buttons are pressed by the character.
		if (name === 'ok') await sendKey('char', name, {text: '\r'});
	};

	/** Polls until `check` answers true. Any other answer but false says what is there instead. */
	const expect = async (description, check, timeout = EXPECT_TIMEOUT_MS) => {
		const deadline = Date.now() + timeout;
		let seen;
		for (;;) {
			// The page may be on its way to another one.
			seen = await check().catch((error) => error.message);
			if (seen === true) return;
			if (Date.now() > deadline) break;
			await sleep(POLL_MS);
		}
		throw new Error(`expected ${description}${seen === false ? '' : `, found ${seen}`}`);
	};

	/** Waits for the focus and the page to hold still, and answers the focus. */
	const settle = async () => {
		let previous;
		for (let i = 0; i < 50; i++) {
			const current = [await look('focus'), await look('photos')];
			if (isDeepStrictEqual(current, previous)) break;
			previous = current;
			await sleep(POLL_MS);
		}
		return previous[0];
	};

	/** Presses keys, "down right ok", several times if asked. */
	const press = async (keys, times = 1) => {
		for (const name of Array(times).fill(keys.split(' ')).flat()) {
			trail.push(name);
			await keyDown(name);
			await sendKey('keyUp', name);
			await sleep(KEY_GAP_MS);
		}
	};

	const hold = async (name, ms) => {
		trail.push(`${name} held`);
		const end = Date.now() + ms;
		await keyDown(name);
		while (Date.now() < end) {
			await sleep(HELD_KEY_MS);
			await keyDown(name, true);
		}
		await sendKey('keyUp', name);
	};

	// Follows the boxes on screen rather than a list of keys, so it survives a new layout, but only by
	// pressing keys: it fails on a control the remote can't reach.
	const walk = async (find, name, isVerticalFirst) => {
		const tried = new Set();
		await expect(`"${name}" on screen`, async () => !!(await find()));
		for (let step = 0; step < MAX_STEPS; step++) {
			const focus = await settle();
			const target = await find();
			if (!target) throw new Error(`"${name}" left the screen on the way to it`);
			if (isDeepStrictEqual(focus, target)) return;
			const from = focus ? `${focus.photo} ${focus.label} ${Math.round(focus.box.left / 50)}` : '';
			const key = directions(focus?.box, target.box, isVerticalFirst).find((candidate) => !tried.has(`${from} ${candidate}`));
			if (!key) break;
			tried.add(`${from} ${key}`);
			await press(key);
		}
		throw new Error(`the arrows don't lead to "${name}"`);
	};

	/** Moves the focus to a control. `way`: which arrows to press first when both ways are open. */
	const goTo = (name, way = 'horizontally') => walk(() => look('control', name), name, way === 'vertically');
	const choose = async (name, way) => {
		await goTo(name, way);
		await press('ok');
	};

	const expectText = (text) => expect(`the text "${text}"`, async () => (await look('texts')).includes(text));

	const type = async (text) => {
		await press('ok');
		await expect('a text input', async () => (await look('focus'))?.role === 'input');
		trail.push(`"${text}"`);
		for (const character of text) await send('Input.dispatchKeyEvent', {type: 'char', text: character});
		await press('ok');
		await expect('the text input to close', async () => (await look('focus'))?.role !== 'input');
	};

	const load = async () => {
		await send('Page.navigate', {url: appUrl});
		await expect('the app to start', () => evaluate(`!!window.__probe && !!document.getElementById('root') && document.getElementById('root').childElementCount > 0`));
	};

	return {
		focus: () => look('focus'),
		hasFocusGrown: () => look('hasFocusGrown'),
		photos: () => look('photos'),
		texts: () => look('texts'),
		picture: () => look('picture'),
		video: () => look('video'),
		control: (name) => look('control', name),
		controls: () => look('controls'),
		exits: () => evaluate('window.__probe.exits'),
		errors: () => evaluate('window.__probe.errors'),
		/** Where the date rail is, whatever has the focus. */
		monthRail: () => look('monthRail'),
		stored: async (key) => JSON.parse(await evaluate(`localStorage.getItem(${JSON.stringify(key)})`)),

		/** Starts the app on a TV that remembers only this. */
		launch: async (storage = {}) => {
			trail.length = 0;
			// Any file of the same origin gives access to its storage without starting the app.
			await send('Page.navigate', {url: new URL('appinfo.json', appUrl).href});
			await expect('an empty page', () => evaluate(`location.pathname === '/appinfo.json' && document.readyState === 'complete'`));
			const entries = Object.entries(storage).map(([key, value]) => `localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(JSON.stringify(value))});`);
			await evaluate(`localStorage.clear(); ${entries.join(' ')}`);
			// Nor any photo seen in another journey.
			await send('Network.clearBrowserCache');
			await load();
		},
		relaunch: async () => {
			trail.push('(relaunch)');
			await send('Page.navigate', {url: 'about:blank'});
			await load();
		},

		/** Goes to another app for a moment, as with the Home button. */
		leaveAndComeBack: async () => {
			trail.push('(away and back)');
			await look('setForeground', false);
			await sleep(200);
			await look('setForeground', true);
		},

		press,
		hold,
		goTo,
		choose,
		settle,
		wait: sleep,
		/** Types in the input under this label. */
		fill: async (name, text) => {
			await walk(() => look('field', name), name, false);
			await type(text);
		},
		/** Types in the box that shows this text. */
		typeIn: async (name, text) => {
			await goTo(name, 'vertically');
			await type(text);
		},
		/** Goes along a row of icon buttons, which only their tooltip names, and presses one. */
		chooseIcon: async (name) => {
			for (let step = 0; step < 8; step++) {
				const deadline = Date.now() + TOOLTIP_MS;
				while (Date.now() < deadline) {
					const {label} = (await look('focus')) ?? {};
					if (label === name || (await look('tooltip')) === name) {
						await press('ok');
						return;
					}
					await sleep(POLL_MS);
				}
				await press('right');
			}
			throw new Error(`no button is named "${name}"`);
		},

		expect,
		expectText,
		expectNoText: (text) => expect(`no text "${text}"`, async () => !(await look('texts')).includes(text)),
		expectFocus: (name) => expect(`the focus on "${name}"`, async () => isDeepStrictEqual(await look('focus'), await look('control', name)) || describeFocus(await look('focus'))),
		expectFocusOnPhoto: (number) =>
			expect(`the focus on photo ${number}`, async () => {
				const focus = await look('focus');
				return (focus?.photo === number && focus.isVisible) || describeFocus(focus);
			}),
		expectPicture: (number) =>
			expect(`photo ${number} on the whole screen`, async () => {
				const picture = await look('picture');
				return picture?.photo === number || (picture ? `photo ${picture.photo}` : 'none');
			}),

		/** What helps to understand a failure. */
		report: async (screenshotPath) => {
			const {data} = await send('Page.captureScreenshot', {format: 'png'});
			await writeFile(screenshotPath, Buffer.from(data, 'base64'));
			const errors = await evaluate('window.__probe.errors');
			return [
				...errors.map((error) => `uncaught error in the app: ${error}`),
				`keys: ${trail.slice(-25).join(' ')}`,
				`focus: ${describeFocus(await look('focus'))}`,
				`texts: ${(await look('texts')).join(' / ').slice(0, 400)}`,
				`screen: ${screenshotPath}`,
			];
		},
	};
}
