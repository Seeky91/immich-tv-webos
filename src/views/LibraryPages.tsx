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

// No timeline of videos on the server, hence no date rail here. Nor a slideshow, which leaves videos out.
export const VideosPage: React.FC<PageProps> = ({onBack, contentWidth}) => {
	const t = useT();
	const {groups, isLoading, error, refetch} = useSearch(VIDEOS);
	const count = useMemo(() => groups.reduce((sum, group) => sum + group.count, 0), [groups]);
	return (
		<AssetGridView
			title={t('videos')}
			subtitle={count >= METADATA_SEARCH_LIMIT ? t('videosLatest', {count}) : t('itemCount', {count})}
			groups={groups}
			hasSlideshow={false}
			isLoading={isLoading}
			error={error}
			onRetry={refetch}
			isEmpty={groups.length === 0}
			emptyText={t('videosEmpty')}
			onBack={onBack}
			contentWidth={contentWidth}
		/>
	);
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
