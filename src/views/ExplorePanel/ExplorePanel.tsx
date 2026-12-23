import React, {useCallback, useContext, useMemo} from 'react';
import {ErrorRetry} from '../../components/ErrorRetry';
import {Glyph} from '../../components/Glyph/Glyph';
import {PersonCard} from '../../components/PersonCard/PersonCard';
import {PlaceCard, placeCardSpotlightId} from '../../components/PlaceCard';
import {ThumbnailCard} from '../../components/ThumbnailCard';
import type {Person, Place} from '../../domain/types';
import {useCanOrderByDateAdded} from '../../hooks/useCanOrderByDateAdded';
import {useFocusOnRecovery} from '../../hooks/useFocusOnRecovery';
import {useFocusOnReturn} from '../../hooks/useFocusOnReturn';
import {useFocusOnVisit, VisitContext} from '../../hooks/useFocusOnVisit';
import {usePeople} from '../../hooks/usePeople';
import {usePlaces} from '../../hooks/usePlaces';
import {useT, type LabelKey} from '../../i18n';
import type {DetailView, RoutePanelProps} from '../../types/navigation';
import {isServerDown, presentError} from '../../utils/presentError';
import {SpottableDiv} from '../../utils/spotlight';
import css from './ExplorePanel.module.less';

const PEOPLE_SHOWN = 8;
const PLACES_SHOWN = 5;
const NO_PEOPLE: Person[] = [];
const NO_PLACES: Place[] = [];

type LibraryPage = Extract<DetailView, {kind: 'videos' | 'recent' | 'archive'}>['kind'];

const LIBRARY: readonly {kind: LibraryPage; icon: string; labelKey: LabelKey}[] = [
	{kind: 'videos', icon: 'movies', labelKey: 'videos'},
	{kind: 'recent', icon: 'download', labelKey: 'recentlyAdded'},
	{kind: 'archive', icon: 'archive', labelKey: 'archive'},
];

/** The tile that opens a page, which gets the focus back from it. */
function tileSpotlightId(detail: DetailView): string {
	switch (detail.kind) {
		case 'person':
			return `explore-person-${detail.person.id}`;
		case 'place':
			return `explore-${placeCardSpotlightId(detail.city)}`;
		default:
			return `explore-${detail.kind}`;
	}
}

const LibraryTile: React.FC<{kind: LibraryPage; icon: string; labelKey: LabelKey; onOpenDetail: (detail: DetailView) => void}> = ({kind, icon, labelKey, onOpenDetail}) => {
	const t = useT();
	const open = useCallback(() => onOpenDetail({kind}), [kind, onOpenDetail]);
	return (
		<SpottableDiv className={css.libraryTile} role="button" onClick={open} spotlightId={tileSpotlightId({kind})}>
			<Glyph name={icon} size={72} />
			<span className={css.libraryLabel}>{t(labelKey)}</span>
		</SpottableDiv>
	);
};

/**
 * The ways into the library other than by date and by album. A section with nothing in it is left out, and so is one that
 * the server does not know or refuses to this key: it is not for the user to do anything about it.
 */
const ExplorePanel: React.FC<RoutePanelProps> = ({openedDetail, onOpenDetail}) => {
	const t = useT();
	const {data: people = NO_PEOPLE, isLoading: arePeopleLoading, isLoadingError: havePeopleFailed, error: peopleError, refetch: refetchPeople} = usePeople();
	const {data: places = NO_PLACES, isLoading: arePlacesLoading, isLoadingError: havePlacesFailed, error: placesError, refetch: refetchPlaces} = usePlaces();
	const canOrderByDateAdded = useCanOrderByDateAdded();
	const visit = useContext(VisitContext);

	const shownPeople = useMemo(() => {
		const named = people.filter(({name}) => name);
		return (named.length ? named : people).slice(0, PEOPLE_SHOWN);
	}, [people]);
	const shownPlaces = useMemo(() => places.slice().sort((a, b) => b.photoDate.localeCompare(a.photoDate)).slice(0, PLACES_SHOWN), [places]);
	const countryCount = useMemo(() => new Set(places.flatMap(({country}) => country ?? [])).size, [places]);

	const openPerson = useCallback((person: Person) => onOpenDetail({kind: 'person', person}), [onOpenDetail]);
	const openPeople = useCallback(() => onOpenDetail({kind: 'people'}), [onOpenDetail]);
	const openPlace = useCallback((city: string) => onOpenDetail({kind: 'place', city}), [onOpenDetail]);
	const openPlaces = useCallback(() => onOpenDetail({kind: 'places'}), [onOpenDetail]);

	const failure = [havePeopleFailed && peopleError, havePlacesFailed && placesError].find(isServerDown);
	const retry = useCallback(() => {
		if (havePeopleFailed) void refetchPeople();
		if (havePlacesFailed) void refetchPlaces();
	}, [havePeopleFailed, havePlacesFailed, refetchPeople, refetchPlaces]);

	useFocusOnReturn(openedDetail && tileSpotlightId(openedDetail), String);
	// The first tile is known once the people are, or once there are none.
	const isReady = !arePeopleLoading && (people.length > 0 || !arePlacesLoading) && !failure;
	useFocusOnVisit(isReady);
	useFocusOnRecovery(!!failure, isReady ? visit?.containerId : undefined);

	return (
		<div className={css.page}>
			<h1 className={css.title}>{t('menuExplore')}</h1>
			{!!failure && (
				<div className={css.failure}>
					<ErrorRetry message={presentError(failure)} onRetry={retry} />
				</div>
			)}
			{(arePeopleLoading || people.length > 0) && (
				<section>
					<h2 className={css.heading}>{t('people')}</h2>
					<div className={css.people}>
						{shownPeople.map((person) => (
							<PersonCard key={person.id} person={person} spotlightId={tileSpotlightId({kind: 'person', person})} onSelect={openPerson} className={css.person} />
						))}
						{people.length > 0 && (
							<SpottableDiv className={css.allPeople} role="button" onClick={openPeople} spotlightId={tileSpotlightId({kind: 'people'})}>
								<div className={css.allPeopleDisc}>
									<Glyph name="arrowsmallright" size={144} />
								</div>
								<div className={css.allPeopleLabel}>{t('seeAll')}</div>
							</SpottableDiv>
						)}
					</div>
				</section>
			)}
			{(arePlacesLoading || places.length > 0) && (
				<section>
					<h2 className={css.heading}>{t('places')}</h2>
					<div className={css.places}>
						{shownPlaces.map((place) => (
							<div key={place.city} className={css.place}>
								<PlaceCard place={place} onSelect={openPlace} spotlightId={tileSpotlightId({kind: 'place', city: place.city})} isWide />
							</div>
						))}
						{places.length > 0 && (
							<div className={css.place}>
								<ThumbnailCard
									thumbnailUrl={null}
									cover={
										<div className={css.allPlaces}>
											<Glyph name="location" size={72} />
											<div className={css.allPlacesLabel}>{t('seeAll')}</div>
										</div>
									}
									isWide
									title={t('placeCount', {count: places.length})}
									secondaryLine={countryCount > 0 && t('placeCountries', {count: countryCount})}
									onClick={openPlaces}
									spotlightId={tileSpotlightId({kind: 'places'})}
								/>
							</div>
						)}
					</div>
				</section>
			)}
			<section>
				<h2 className={css.heading}>{t('library')}</h2>
				<div className={css.library}>
					{LIBRARY.map((tile) => (tile.kind !== 'recent' || canOrderByDateAdded) && <LibraryTile key={tile.kind} {...tile} onOpenDetail={onOpenDetail} />)}
				</div>
			</section>
		</div>
	);
};

export default ExplorePanel;
