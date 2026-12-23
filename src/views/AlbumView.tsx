import React, {useMemo, useState} from 'react';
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

	// The timeline waits for the album's order, which drives the server-side sort. It is the one known as the page opens:
	// another one means another list, which would take away what is on screen. It is there the next time.
	const [order, setOrder] = useState(album?.order);
	if (album && !order) setOrder(album.order);
	const scope = useMemo<TimelineScope | null>(() => (album && order ? {kind: 'album', albumId, order, isShared: album.isShared} : null), [albumId, album, order]);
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
