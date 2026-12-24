import React, {useMemo} from 'react';
import {METADATA_SEARCH_LIMIT} from '../api/ImmichRepository';
import {AssetGridView} from '../components/AssetGridView';
import {TimelinePage} from '../components/TimelinePage';
import type {TimelineScope} from '../domain/types';
import {useSearch, type SearchQuery} from '../hooks/useSearch';
import {useT} from '../i18n';
import type {PageProps} from '../types/navigation';
import {partnerPhotos} from '../utils/settings';
import {useStoreValue} from '../utils/valueStore';

const VIDEOS: SearchQuery = {type: 'videos'};
const ARCHIVE: TimelineScope = {kind: 'archive'};

interface SearchPageProps extends PageProps {
	/** Keeps its identity between two renders. */
	query: SearchQuery;
	title: string;
	empty: string;
	hasSlideshow?: boolean;
}

/** What a search finds, under a title and how many there are. The server has no timeline of it, hence no date rail. */
const SearchPage: React.FC<SearchPageProps> = ({query, title, empty, hasSlideshow, onBack, contentWidth}) => {
	const t = useT();
	const {groups, isLoading, error, refetch} = useSearch(query);
	const count = useMemo(() => groups.reduce((sum, group) => sum + group.count, 0), [groups]);
	return (
		<AssetGridView
			title={title}
			subtitle={t(count >= METADATA_SEARCH_LIMIT ? 'latestItems' : 'itemCount', {count})}
			groups={groups}
			hasSlideshow={hasSlideshow}
			isLoading={isLoading}
			error={error}
			onRetry={refetch}
			isEmpty={groups.length === 0}
			emptyText={empty}
			onBack={onBack}
			contentWidth={contentWidth}
		/>
	);
};

export const PlacePage: React.FC<PageProps & {city: string}> = ({city, ...page}) => {
	const t = useT();
	const query = useMemo<SearchQuery>(() => ({type: 'city', value: city}), [city]);
	return <SearchPage {...page} query={query} title={city} empty={t('placeEmpty')} />;
};

// No slideshow, which leaves videos out.
export const VideosPage: React.FC<PageProps> = (page) => {
	const t = useT();
	return <SearchPage {...page} query={VIDEOS} title={t('videos')} empty={t('videosEmpty')} hasSlideshow={false} />;
};

export const RecentPage: React.FC<PageProps> = (page) => {
	const t = useT();
	// Those of Photos, in another order: hence the same setting.
	const withPartners = useStoreValue(partnerPhotos);
	const scope = useMemo<TimelineScope>(() => ({kind: 'recent', withPartners}), [withPartners]);
	return <TimelinePage {...page} scope={scope} title={t('recentlyAdded')} />;
};

export const ArchivePage: React.FC<PageProps> = (page) => {
	const t = useT();
	return <TimelinePage {...page} scope={ARCHIVE} title={t('archive')} empty={t('archiveEmpty')} />;
};
