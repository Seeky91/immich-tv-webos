import React, {useCallback, useMemo} from 'react';
import {useRepository} from '../domain/RepositoryContext';
import type {Album} from '../domain/types';
import {useT} from '../i18n';
import {ThumbnailCard} from './ThumbnailCard';
import {formatAlbumDateRange} from '../utils/FormattingService';

interface AlbumCardProps {
	album: Album;
	onSelect?: (albumId: string) => void;
	isEntryPoint?: boolean;
	isMarked?: boolean;
	isHidden?: boolean;
}

export const albumCardSpotlightId = (albumId: string): string => `album-card-${albumId}`;

export const AlbumCard: React.FC<AlbumCardProps> = React.memo(({album, onSelect, isEntryPoint, isMarked, isHidden}) => {
	const t = useT();
	const repository = useRepository();
	const thumbnailUrl = useMemo(
		() => (album.albumThumbnailAssetId ? repository.thumbnailUrl(album.albumThumbnailAssetId) : null),
		[repository, album.albumThumbnailAssetId]
	);

	const handleClick = useCallback(() => onSelect?.(album.id), [album.id, onSelect]);
	const dates = formatAlbumDateRange(album.startDate, album.endDate);
	const count = t('itemCount', {count: album.assetCount});

	return (
		<ThumbnailCard
			thumbnailUrl={thumbnailUrl}
			title={album.albumName}
			secondaryLine={dates || count}
			secondaryTrailing={dates ? count : undefined}
			onClick={handleClick}
			spotlightId={albumCardSpotlightId(album.id)}
			isEntryPoint={isEntryPoint}
			isMarked={isMarked}
			isHidden={isHidden}
		/>
	);
});

AlbumCard.displayName = 'AlbumCard';
