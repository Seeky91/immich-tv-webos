import React from 'react';
import AlbumView from './AlbumView';
import PlaceView from './PlaceView';
import type {DetailView} from '../types/navigation';

interface DetailPageProps {
	detail: DetailView;
	onBack: () => void;
	contentWidth: number;
}

/** The page of a detail view, whichever it is. */
export function DetailPage({detail, onBack, contentWidth}: DetailPageProps): React.ReactElement {
	switch (detail.kind) {
		case 'album':
			return <AlbumView albumId={detail.albumId} onBack={onBack} contentWidth={contentWidth} />;
		case 'place':
			return <PlaceView city={detail.city} onBack={onBack} contentWidth={contentWidth} />;
	}
}
