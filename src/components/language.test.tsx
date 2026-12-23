import React from 'react';
import {act, render, screen} from '@testing-library/react';
import {RepositoryProvider} from '../domain/RepositoryContext';
import type {PhotoRepository} from '../domain/PhotoRepository';
import type {Album, TimelineAsset} from '../domain/types';
import {setLanguagePreference} from '../i18n';
import {AlbumCard} from './AlbumCard';
import {DateHeader} from './DateHeader';
import {DateScrubber} from './DateScrubber/DateScrubber';
import {MediaControls} from './MediaViewer/MediaControls';
import {NavigationRail} from './NavigationRail/NavigationRail';
import {PlaceCard} from './PlaceCard';
import {RoundButton} from './RoundButton';

const repository = {thumbnailUrl: (id: string) => `/thumbnail/${id}`} as PhotoRepository;
const album = {id: 'album', albumName: 'Trip', albumThumbnailAssetId: null, assetCount: 1248, startDate: '2016-05-11T00:00:00.000Z', endDate: '2016-08-27T00:00:00.000Z'} as Album;
const video: TimelineAsset = {id: 'video', type: 'VIDEO', ratio: 1.5, localDateTime: '2026-11-01T18:42:00.000Z', durationSeconds: 27, city: 'Munich', country: 'Germany'};
const buckets = [{timeBucket: '2026-12-01', count: 1}];
const noop = () => {};
const controls = {rootRef: null, position: '1 / 2', controlsVisible: true, canGoPrev: true, canGoNext: true, onPrev: noop, onNext: noop, onClose: noop, actions: [], onActionBarFocusChange: noop};

beforeEach(() => setLanguagePreference('en'));
afterEach(() => {
	setLanguagePreference('tv');
	localStorage.clear();
});

const textOf = (node: Element) => node.textContent!.replace(/\u00A0/g, ' ');

// Each of them is memoized: nothing but the language changes here.
test.each([
	['DateHeader', <DateHeader key="0" timeBucket="2020-11-01" />, 'Sun, Nov 1, 2020', 'dim. 1er nov. 2020'],
	['AlbumCard', <AlbumCard key="0" album={album} />, 'May – Aug 2016', 'mai – août 2016'],
	['AlbumCard', <AlbumCard key="0" album={album} />, '1,248 items', '1 248 éléments'],
	['PlaceCard', <PlaceCard key="0" place={{city: 'Munich', country: 'Germany', thumbnailAssetId: 'a', photoDate: ''}} />, 'Germany', 'Allemagne'],
	['MediaInfo', <MediaControls key="0" {...controls} asset={video} isVideo />, 'Sunday, Nov 1, 2026', 'dimanche 1er novembre 2026'],
	['MediaInfo', <MediaControls key="0" {...controls} asset={video} isVideo />, 'Munich, Germany', 'Munich, Allemagne'],
	[
		'DateScrubber',
		<DateScrubber key="0" spotlightId="dates" buckets={buckets} bucketHeights={[1]} activeIndex={0} isLoading={false} hasError onJump={noop} onChoose={noop} onExit={noop} />,
		'Dec 2026Couldn’t load',
		'déc. 2026Échec du chargement',
	],
	['NavigationRail', <NavigationRail key="0" activeView="photos" onNavigate={noop} onOpenAccount={noop} accountLetter="L" accountGradient="#000" />, 'Favorites', 'Favoris'],
])('%s follows the language on screen', (_name, element, english, french) => {
	const {container} = render(<RepositoryProvider repository={repository}>{element}</RepositoryProvider>);
	expect(textOf(container)).toContain(english);
	act(() => setLanguagePreference('fr'));
	expect(textOf(container)).toContain(french);
});

test('a button that shows only an icon has a name, in the language of the app', () => {
	setLanguagePreference('fr');
	render(<MediaControls {...controls} asset={video} isVideo />);
	expect(screen.getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual(['Fermer', 'Précédent', 'Suivant']);
});

test('a round button is named by its tooltip, or by its own text if it has one', () => {
	render(
		<>
			<RoundButton icon="rotate" tooltipText="Rotate" onClick={noop} />
			<RoundButton tooltipText="Interval" onClick={noop}>10 s</RoundButton>
		</>
	);
	expect(screen.getAllByRole('button').map((button) => button.getAttribute('aria-label') ?? textOf(button))).toEqual(['Rotate', '10 s']);
});
