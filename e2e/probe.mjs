/**
 * What a viewer sees of the app: texts, roles, what has the focus, what is on screen. Never a class name of
 * ours: they change with the interface. Sent as source to every page before its own scripts, so it can use
 * nothing from this module, nor any syntax Chromium 53 can't read.
 */
export function installProbe() {
	const probe = {errors: [], exits: 0};
	window.__probe = probe;
	window.addEventListener('error', (event) => event.message && probe.errors.push(event.message));
	window.addEventListener('unhandledrejection', (event) => probe.errors.push(String((event.reason && event.reason.stack) || event.reason)));
	// The language of the TV, if a journey gave it one.
	let locale;
	try {
		locale = JSON.parse(localStorage.getItem('e2e_tv_language')) || undefined;
	} catch (error) {
		// about:blank has no storage.
	}
	// platformBack asks the system to leave the app: it is what Back does at a root view.
	window.webOSSystem = window.PalmSystem = {identifier: 'e2e', locale, deviceInfo: '{}', platformBack: () => probe.exits++, activate: () => {}, stageReady: () => {}};

	/** What the page is told when another app covers this one, and when it comes back. */
	probe.setForeground = (isForeground) => {
		Object.defineProperty(document, 'visibilityState', {configurable: true, value: isForeground ? 'visible' : 'hidden'});
		Object.defineProperty(document, 'hidden', {configurable: true, value: !isForeground});
		document.dispatchEvent(new window.Event('visibilitychange', {bubbles: true}));
	};

	const all = (selector, root = document) => Array.from(root.querySelectorAll(selector));
	const isVisible = (element) => {
		const box = element.getBoundingClientRect();
		if (!box.width || !box.height || box.right <= 0 || box.bottom <= 0 || box.left >= window.innerWidth || box.top >= window.innerHeight) return false;
		if (window.getComputedStyle(element).visibility === 'hidden') return false;
		for (let node = element; node; node = node.parentElement) if (window.getComputedStyle(node).opacity < 0.5) return false;
		return true;
	};
	// Without the glyphs of the icon font.
	const clean = (text) => text.replace(/[\uE000-\uF8FF]|[\uDB40-\uDBFF][\uDC00-\uDFFF]/g, '').replace(/\s+/g, ' ').trim();
	const textsIn = (root, isWanted) => {
		const texts = [];
		const walker = document.createTreeWalker(root, window.NodeFilter.SHOW_TEXT, null, false);
		while (walker.nextNode()) {
			const text = clean(walker.currentNode.nodeValue);
			if (text && (!isWanted || isWanted(walker.currentNode.parentElement))) texts.push(text);
		}
		return texts;
	};
	// An asset's number, as in library.mjs.
	const numberOf = (id) => (id ? Number(id.slice(-12)) : null);
	const numberInUrl = (url) => numberOf((/\/assets\/([^/]+)\//.exec(url) || [])[1]);

	const describe = (element) => {
		const {left, top, right, bottom} = element.getBoundingClientRect();
		const images = all('img', element);
		return {
			photo: numberOf(element.getAttribute('data-asset-id')),
			label: element.getAttribute('aria-label') || textsIn(element).join(' '),
			role: element.getAttribute('role') || element.tagName.toLowerCase(),
			value: element.getAttribute('aria-valuetext'),
			isChecked: element.getAttribute('aria-checked') === 'true',
			isVisible: isVisible(element),
			hasPicture: images.length > 0 && images.every((image) => image.naturalWidth > 0),
			box: {left, top, right, bottom},
		};
	};
	// Behind a modal, nothing counts.
	const controls = () => all('.spottable', document.querySelector('[aria-modal="true"]') || document).filter(isVisible);
	const isNamed = (name) => (element) => element.getAttribute('aria-label') === name || textsIn(element).indexOf(name) >= 0;

	/** What has the focus, or null. */
	probe.focus = () => (document.activeElement && document.activeElement !== document.body ? describe(document.activeElement) : null);
	/** The control in focus is drawn larger, as Sandstone does with a part of its buttons. */
	probe.hasFocusGrown = () => all('*', document.activeElement).some((part) => window.getComputedStyle(part).transform !== 'none');
	/** The photo cards on screen. */
	probe.photos = () => all('[data-asset-id]').filter(isVisible).map(describe);
	/** The control on screen that shows this text, or null. */
	probe.control = (name) => controls().filter(isNamed(name)).map(describe)[0] || null;
	/** The controls on screen, each with where its texts are: they may stick out of it. */
	probe.controls = () =>
		controls().map((element) => {
			const texts = [];
			const walker = document.createTreeWalker(element, window.NodeFilter.SHOW_TEXT, null, false);
			while (walker.nextNode()) {
				const text = clean(walker.currentNode.nodeValue);
				const range = document.createRange();
				range.selectNodeContents(walker.currentNode);
				const {left, top, right, bottom} = range.getBoundingClientRect();
				if (text) texts.push({text, box: {left, top, right, bottom}});
			}
			return Object.assign(describe(element), {texts});
		});
	/** The date rail on screen, or null. */
	probe.monthRail = () => controls().filter((element) => element.getAttribute('role') === 'scrollbar').map(describe)[0] || null;
	/** The input under this label. */
	probe.field = (name) => all('label').filter((label) => isVisible(label) && clean(label.textContent) === name).map((label) => describe(label.parentElement.querySelector('.spottable')))[0] || null;
	/** Every text on screen, in the order of the page. */
	probe.texts = () => textsIn(document.body, (element) => !/^(SCRIPT|STYLE)$/.test(element.tagName) && isVisible(element));
	/** The name of an icon button: a tooltip, in the layer Enact opens its popups in. */
	probe.tooltip = () => {
		const layer = document.getElementById('floatLayer');
		return layer ? textsIn(layer, isVisible).join(' ') : '';
	};
	// Degrees clockwise.
	const turnOf = (element) => {
		let turn = 0;
		for (let node = element; node; node = node.parentElement) {
			const [, a, b] = /^matrix\(([^,]+), ([^,]+)/.exec(window.getComputedStyle(node).transform) || [];
			if (a) turn += Math.round((Math.atan2(b, a) * 180) / Math.PI);
		}
		return (turn + 360) % 360;
	};
	/** The photo that fills the screen (viewer, slideshow), once it is there. */
	probe.picture = () =>
		all('img')
			.filter((image) => image.naturalWidth && image.getBoundingClientRect().height > window.innerHeight * 0.8 && isVisible(image))
			.map((image) => ({photo: numberInUrl(image.src), turn: turnOf(image)}))[0] || null;
	probe.video = () => all('video').filter(isVisible).map((video) => ({photo: numberInUrl(video.currentSrc), time: video.currentTime, isPaused: video.paused, width: video.videoWidth}))[0] || null;
}
