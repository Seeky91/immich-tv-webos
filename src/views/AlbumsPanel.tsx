import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {AlbumCard, albumCardSpotlightId} from '../components/AlbumCard';
import {ALBUM_FILTER_SPOTLIGHT_ID, AlbumsToolbar} from '../components/AlbumsToolbar/AlbumsToolbar';
import {CollectionGrid} from '../components/CollectionGrid/CollectionGrid';
import {QueryStateView} from '../components/QueryStateView';
import {FollowingSectionRail, SectionRailSpacer} from '../components/SectionRail/SectionRail';
import {filterAlbums, sortAlbums, type AlbumSort} from '../domain/albumList';
import {useAlbums} from '../hooks/useAlbums';
import {useAlbumSections} from '../hooks/useAlbumSections';
import {useAlbumSort} from '../hooks/useAlbumSort';
import {useFocusOnRemoval} from '../hooks/useFocusOnRemoval';
import {useFocusOnReturn} from '../hooks/useFocusOnReturn';
import {useFocusOnVisit} from '../hooks/useFocusOnVisit';
import {useWebOSKeys} from '../hooks/useWebOSKeys';
import type {Album} from '../domain/types';
import type {RoutePanelProps} from '../types/navigation';
import {useT} from '../i18n';
import {forceFocus} from '../utils/spotlight';

const NO_ALBUMS: Album[] = [];

const AlbumsPanel: React.FC<RoutePanelProps> = ({openedDetail, onOpenDetail}) => {
	const t = useT();
	const isCovered = !!openedDetail;
	const {data: albums = NO_ALBUMS, isLoading, error, refetch, retry} = useAlbums({poll: !isCovered});
	const [sort, setSort] = useAlbumSort();
	const [query, setQuery] = useState('');
	const [isTyping, setIsTyping] = useState(false);

	const sortedAlbums = useMemo(() => sortAlbums(albums, sort), [albums, sort]);
	const visibleAlbums = useMemo(() => filterAlbums(sortedAlbums, query), [sortedAlbums, query]);
	const visibleIds = useMemo(() => new Set(visibleAlbums.map((album) => album.id)), [visibleAlbums]);
	const sections = useAlbumSections(visibleAlbums, sort, albums);
	const {showFromStart} = sections;

	const handleSelectAlbum = useCallback((albumId: string) => onOpenDetail({kind: 'album', albumId}), [onOpenDetail]);
	useFocusOnReturn(openedDetail?.kind === 'album' ? openedDetail.albumId : null, albumCardSpotlightId);
	useFocusOnVisit(visibleAlbums.length > 0);
	useFocusOnRemoval(visibleIds, albumCardSpotlightId, ALBUM_FILTER_SPOTLIGHT_ID);

	// The list comes back without a mount, which is all useAlbums sees.
	const wasCoveredRef = useRef(isCovered);
	useEffect(() => {
		if (wasCoveredRef.current && !isCovered) void refetch();
		wasCoveredRef.current = isCovered;
	}, [isCovered, refetch]);

	// A new filter or order is a new list: show it from its start.
	const changeQuery = useCallback(
		(next: string) => {
			setQuery(next);
			showFromStart();
		},
		[showFromStart]
	);

	const changeSort = useCallback(
		(next: AlbumSort) => {
			setSort(next);
			showFromStart();
		},
		[setSort, showFromStart]
	);

	const clearQuery = useCallback(() => {
		changeQuery('');
		forceFocus(ALBUM_FILTER_SPOTLIGHT_ID);
	}, [changeQuery]);
	// Back undoes the filter before it leaves the app. Not while typing: the popup closes itself.
	useWebOSKeys({onBack: query && !isTyping && !isCovered ? clearQuery : undefined});

	if (isCovered) return null;

	const total = albums.length;

	return (
		<QueryStateView
			isLoading={isLoading}
			error={error}
			isEmpty={!total}
			onRetry={retry}
			contentSpotlightId={visibleAlbums[0] && albumCardSpotlightId(visibleAlbums[0].id)}
			loadingText={t('albumsLoading')}
			emptyText={t('albumsNone')}
		>
			<CollectionGrid
				title={t('menuAlbums')}
				subtitle={query ? t('albumCountFound', {found: visibleAlbums.length, count: total}) : t('albumCount', {count: total})}
				toolbar={<AlbumsToolbar query={query} onQueryChange={changeQuery} onTypingChange={setIsTyping} sort={sort} onSortChange={changeSort} />}
				rail={
					sections.hasRail ? (
						<FollowingSectionRail
							ariaLabel={t(sort === 'name' ? 'albumJumpToLetter' : 'albumJumpToYear')}
							labels={sections.labels}
							activeIndex={sections.activeSection}
							onJump={sections.jumpTo}
							onExit={sections.leaveRail}
							onFocusChange={sections.handleRailFocusChange}
						/>
					) : sections.reservesRail ? (
						<SectionRailSpacer />
					) : undefined
				}
				emptyMessage={visibleAlbums.length ? undefined : t('albumNoMatch', {query})}
				cbScrollTo={sections.captureScrollTo}
				onScrollStop={sections.handleScrollStop}
				onFocus={sections.handleFocus}
			>
				{/* Filtered-out cards stay mounted, hidden: bringing them back costs a layout, not a
				    mount of every card and a decode of its cover (TV hardware). */}
				{sortedAlbums.map((album) => (
					<AlbumCard
						key={album.id}
						album={album}
						onSelect={handleSelectAlbum}
						isEntryPoint={album === visibleAlbums[0]}
						isMarked={album.id === sections.railTargetId}
						isHidden={!visibleIds.has(album.id)}
					/>
				))}
			</CollectionGrid>
		</QueryStateView>
	);
};

export default AlbumsPanel;
