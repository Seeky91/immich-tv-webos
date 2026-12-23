import React from 'react';
import AlbumView from './AlbumView';
import {ArchivePage, RecentPage, VideosPage} from './LibraryPages';
import PeoplePage from './PeoplePage/PeoplePage';
import PersonPage from './PersonPage';
import PlacesPage from './PlacesPage';
import PlaceView from './PlaceView';
import type {DetailView, PageProps} from '../types/navigation';

interface DetailPageProps extends PageProps {
	detail: DetailView;
	onOpenDetail: (detail: DetailView) => void;
}

/** The page of a detail view, whichever it is. */
export function DetailPage({detail, onOpenDetail, ...page}: DetailPageProps): React.ReactElement {
	switch (detail.kind) {
		case 'album':
			return <AlbumView {...page} albumId={detail.albumId} />;
		case 'people':
			return <PeoplePage {...page} onOpenDetail={onOpenDetail} />;
		case 'person':
			return <PersonPage {...page} person={detail.person} />;
		case 'places':
			return <PlacesPage {...page} onOpenDetail={onOpenDetail} />;
		case 'place':
			return <PlaceView {...page} city={detail.city} />;
		case 'videos':
			return <VideosPage {...page} />;
		case 'recent':
			return <RecentPage {...page} />;
		case 'archive':
			return <ArchivePage {...page} />;
	}
}
