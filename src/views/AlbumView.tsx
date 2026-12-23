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
	const {data: album, isLoading: isAlbumLoading, error: albumError, refetch: refetchAlbum} = useAlbumDetails(albumId);

	// The timeline waits for the album's order, which drives the server-side sort.
	const scope = useMemo<TimelineScope | null>(() => (album ? {kind: 'album', albumId, order: album.order, isShared: album.isShared} : null), [albumId, album]);
	const {timeline, isLoading: isTimelineLoading, error: timelineError, refetch: refetchTimeline} = useTimeline(scope);

	return (
		<AssetGridView
			title={album?.albumName ?? ''}
			subtitle={album ? t('itemCount', {count: album.assetCount}) : ''}
			timeline={timeline}
			isLoading={isAlbumLoading || isTimelineLoading}
			error={albumError ?? timelineError}
			onRetry={album ? refetchTimeline : refetchAlbum}
			isEmpty={!album || timeline.allBuckets.length === 0}
			emptyText={t('albumEmpty')}
			onBack={onBack}
			contentWidth={contentWidth}
		/>
	);
};

export default AlbumView;
