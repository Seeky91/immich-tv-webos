import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react';
import Spotlight from '@enact/spotlight';
import {spottableClass} from '@enact/spotlight/Spottable';
import {AssetGridView} from './AssetGridView';

jest.mock('./TimelineGrid/TimelineGrid', () => ({TimelineGrid: jest.requireActual('react').forwardRef(() => null)}));

const RIGHT = {key: 'ArrowRight', keyCode: 39};
const LEFT = {key: 'ArrowLeft', keyCode: 37};

function openAlbum(groups: {timeBucket: string; count: number; assets: never[]}[]) {
	render(
		<AssetGridView
			title="Album"
			subtitle=""
			groups={groups}
			isLoading={false}
			error={null}
			isEmpty={!groups.length}
			spotlightId="album-grid"
			onRetry={jest.fn()}
			onBack={() => {}}
			contentWidth={1600}
		/>
	);
	const back = document.querySelector<HTMLElement>('[data-spotlight-id="album-grid-back"]')!;
	back.focus();
	return back;
}

// Whatever the photos below: with a single one on the left, Spotlight's geometry used to go down to
// it instead of reaching the button.
describe('AssetGridView header', () => {
	beforeAll(() => Spotlight.initialize({selector: `.${spottableClass}`, restrict: 'none'}));
	afterAll(() => Spotlight.terminate());

	test('Right goes from the back arrow to Slideshow, Left comes back', () => {
		const back = openAlbum([{timeBucket: '2026-03-01', count: 1, assets: []}]);
		fireEvent.keyDown(back, RIGHT);
		const slideshow = screen.getByRole('button', {name: /Slideshow/});
		expect(document.activeElement).toBe(slideshow);
		fireEvent.keyUp(slideshow, RIGHT);
		fireEvent.keyDown(slideshow, LEFT);
		expect(document.activeElement).toBe(back);
	});

	test('Right keeps its usual course while there is no Slideshow button', () => {
		const back = openAlbum([]);
		expect(back.hasAttribute('data-spot-right')).toBe(false);
	});
});
