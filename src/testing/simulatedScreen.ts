export const SCREEN = {width: 1920, height: 1080};

const boxOf = (element: Element): DOMRect => {
	const box = (left: number, top: number, width: number, height: number) => ({left, top, width, height, right: left + width, bottom: top + height, x: left, y: top}) as DOMRect;
	const panelLeft = element.closest('.panelHidden') ? -9999 : 0;
	const scroller = element.closest<HTMLElement>('.scroller');
	if (!scroller || element === scroller) return box(panelLeft, 0, SCREEN.width, SCREEN.height);
	const block = element.closest<HTMLElement>('.dateGroup, .notice');
	const card = element.closest<HTMLElement>('[data-asset-id]');
	const top = Number(/translate3d\(0, ([-\d.]+)px/.exec(block?.style.transform ?? '')?.[1] ?? 0) - scroller.scrollTop;
	if (!card) return box(panelLeft, top, SCREEN.width, 100);
	const {style} = card;
	return box(panelLeft + parseFloat(style.left), top + 100 + parseFloat(style.top), parseFloat(style.width), parseFloat(style.height));
};

/** jsdom has no layout: the grid scrolls as in a browser, each box is where its styles put it, and pictures load. */
export function simulateScreen(): void {
	Object.assign(window, {innerWidth: SCREEN.width, innerHeight: SCREEN.height});
	jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) { return boxOf(this); });
	jest.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(SCREEN.height);
	const offsets = new WeakMap<Element, number>();
	jest.spyOn(Element.prototype, 'scrollTop', 'get').mockImplementation(function (this: Element) { return offsets.get(this) ?? 0; });
	jest.spyOn(Element.prototype, 'scrollTop', 'set').mockImplementation(function (this: Element, value: number) {
		offsets.set(this, Math.max(0, Math.floor(value)));
		window.setTimeout(() => this.dispatchEvent(new Event('scroll')), 5);
	});
	jest.spyOn(window, 'Image').mockImplementation(() => {
		const image = document.createElement('img');
		window.setTimeout(() => image.onload?.(new Event('load')), 1);
		return image;
	});
}
