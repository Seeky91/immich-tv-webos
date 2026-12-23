import React, {useMemo} from 'react';
import {useAlbumDetails} from '../hooks/useAlbumDetails';
import {useTimeline} from '../hooks/useTimeline';
import {AssetGridView} from '../components/AssetGridView';
import type {TimelineScope} from '../domain/types';
import {useT} from '../i18n';

interface AlbumViewProps {
	albumId: string;
	onBack: () => void;
	contentWidth: number;
}

const AlbumView: React.FC<AlbumViewProps> = ({albumId, onBack, contentWidth}) => {
	const t = useT();
	const {data: album, isLoading: isAlbumLoading, isLoadingError: hasAlbumFailed, error: albumError, refetch: refetchAlbum} = useAlbumDetails(albumId);

	// The timeline waits for the album's order, which drives the server-side sort.
	const scope = useMemo<TimelineScope | null>(() => (album ? {kind: 'album', albumId, order: album.order, isShared: album.isShared} : null), [albumId, album]);
	const {timeline, isLoading: isTimelineLoading, error: timelineError, refetch: refetchTimeline} = useTimeline(scope);
	const {allBuckets} = timeline;
	// Not the album's own count, which changes apart from what is on screen.
	const photoCount = useMemo(() => allBuckets.reduce((sum, {count}) => sum + count, 0), [allBuckets]);

	return (
		<AssetGridView
			title={album?.albumName ?? ''}
			subtitle={album && !timelineError ? t('itemCount', {count: photoCount}) : ''}
			timeline={timeline}
			isLoading={isAlbumLoading || isTimelineLoading}
			error={hasAlbumFailed ? albumError : timelineError}
			onRetry={album ? refetchTimeline : refetchAlbum}
			isEmpty={!album || allBuckets.length === 0}
			emptyText={t('albumEmpty')}
			onBack={onBack}
			contentWidth={contentWidth}
		/>
	);
};

export default AlbumView;
