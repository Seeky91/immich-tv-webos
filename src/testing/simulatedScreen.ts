export const SCREEN = {width: 1920, height: 1080};

const boxOf = (element: Element): DOMRect => {
	const box = (left: number, top: number, width: number, height: number) => ({left, top, width, height, right: left + width, bottom: top + height, x: left, y: top}) as DOMRect;
	const panelLeft = element.closest('.behind') ? -9999 : 0;
	const scroller = element.closest<HTMLElement>('.scroller');
	if (!scroller || element === scroller) return box(panelLeft, 0, SCREEN.width, SCREEN.height);
	const block = element.closest<HTMLElement>('.dateGroup, .notice');
	const card = element.closest<HTMLElement>('[data-asset-id]');
	const top = Number(/translate3d\(0, ([-\d.]+)px/.exec(block?.style.transform ?? '')?.[1] ?? 0) - scroller.scrollTop;
	if (!card) return box(panelLeft, top, SCREEN.width, 100);
	const {style} = card;
	return box(panelLeft + parseFloat(style.left), top + 100 + parseFloat(style.top), parseFloat(style.width), parseFloat(style.height));
};

/** Spotlight leaves out what has no size, which nothing has in jsdom: here, what is gone from the page or hidden. */
export function simulateSizes(): void {
	const {getComputedStyle} = window;
	jest.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) =>
		element.isConnected && !element.closest('.hidden') ? getComputedStyle(element, pseudo) : ({display: 'none'} as CSSStyleDeclaration)
	);
}

/** jsdom has no layout: the grid scrolls as in a browser, each box is where its styles put it, and pictures load. */
export function simulateScreen(): void {
	Object.assign(window, {innerWidth: SCREEN.width, innerHeight: SCREEN.height});
	simulateSizes();
	jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) { return boxOf(this); });
	jest.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(SCREEN.height);
	const offsets = new WeakMap<Element, number>();
	const scrollTo = (element: Element, offset: number) => {
		const content = element.querySelector<HTMLElement>('.content');
		const end = content ? parseFloat(content.style.height) - SCREEN.height : Infinity;
		const next = Math.max(0, Math.floor(Math.min(offset, end)));
		if (next !== (offsets.get(element) ?? 0)) window.setTimeout(() => element.dispatchEvent(new Event('scroll')), 5);
		offsets.set(element, next);
		return next;
	};
	// Read again after the content has become shorter, it is no further than its end.
	jest.spyOn(Element.prototype, 'scrollTop', 'get').mockImplementation(function (this: Element) { return scrollTo(this, offsets.get(this) ?? 0); });
	jest.spyOn(Element.prototype, 'scrollTop', 'set').mockImplementation(function (this: Element, value: number) { scrollTo(this, value); });
	jest.spyOn(window, 'Image').mockImplementation(() => {
		const image = document.createElement('img');
		window.setTimeout(() => image.onload?.(new Event('load')), 1);
		return image;
	});
}
