import React, {useCallback, useMemo} from 'react';
import {Glyph} from '../Glyph/Glyph';
import {MediaInfo} from '../MediaInfo/MediaInfo';
import {RoundButton} from '../RoundButton';
import {useAssetDetails} from '../../hooks/useAssetInfo';
import {useT} from '../../i18n';
import {photoDetails} from '../../utils/settings';
import {createSpotlightContainer} from '../../utils/spotlight';
import {useStoreValue} from '../../utils/valueStore';
import type {TimelineAsset} from '../../domain/types';
import chrome from '../MediaChrome.module.less';
import css from './MediaViewer.module.less';

export const ACTION_BAR_SPOTLIGHT_ID = 'media-viewer-actions';

const ActionBar = createSpotlightContainer({enterTo: 'last-focused'});

export interface MediaAction {
	icon: string;
	label: string;
	onClick: () => void;
}

interface MediaControlsProps {
	rootRef: React.Ref<HTMLDivElement>;
	asset: TimelineAsset;
	position: string;
	controlsVisible: boolean;
	canGoPrev: boolean;
	canGoNext: boolean;
	onPrev: () => void;
	onNext: () => void;
	/** The buttons of the bottom bar, in their order, when there is one. */
	actions?: MediaAction[];
	onActionBarFocusChange: (focused: boolean) => void;
}

/** Neither a search nor the timeline of Immich v2 says where a photo was taken: it is asked for one by one. */
const MediaInfoWithoutPlace: React.FC<{asset: TimelineAsset; isShown: boolean}> = ({asset, isShown}) => {
	const details = useAssetDetails(asset.id, isShown);
	const located = useMemo(() => (details ? {...asset, city: details.city, country: details.country} : asset), [asset, details]);
	return <MediaInfo asset={located} />;
};

export const MediaControls: React.FC<MediaControlsProps> = React.memo(
	({rootRef, asset, position, controlsVisible, canGoPrev, canGoNext, onPrev, onNext, actions, onActionBarFocusChange}) => {
		const t = useT();
		const showsDetails = useStoreValue(photoDetails);
		const handleBarFocus = useCallback(() => onActionBarFocusChange(true), [onActionBarFocusChange]);
		const handleBarBlur = useCallback(
			(event: React.FocusEvent<HTMLDivElement>) => {
				if (!event.currentTarget.contains(event.relatedTarget as Node | null)) onActionBarFocusChange(false);
			},
			[onActionBarFocusChange]
		);

		return (
			<div ref={rootRef} className={controlsVisible ? chrome.chrome : `${chrome.chrome} ${chrome.hidden}`}>
				<div className={chrome.topBar}>
					{showsDetails && (asset.city === undefined ? <MediaInfoWithoutPlace asset={asset} isShown={controlsVisible} /> : <MediaInfo asset={asset} />)}
					{position && <span className={chrome.pill}>{position}</span>}
				</div>

				{/* Pointer-only: the D-pad pages with left/right directly. Not Sandstone's buttons, which take a while to mount. */}
				{canGoPrev && (
					<div role="button" aria-label={t('viewerPrevious')} onClick={onPrev} className={`${css.navButton} ${css.navButtonLeft}`}>
						<Glyph name="arrowlargeleft" size={108} />
					</div>
				)}
				{canGoNext && (
					<div role="button" aria-label={t('viewerNext')} onClick={onNext} className={`${css.navButton} ${css.navButtonRight}`}>
						<Glyph name="arrowlargeright" size={108} />
					</div>
				)}

				{actions && (
					<div className={chrome.bottomBar}>
						<ActionBar spotlightId={ACTION_BAR_SPOTLIGHT_ID} className={chrome.actionBar} onFocus={handleBarFocus} onBlur={handleBarBlur}>
							{actions.map(({icon, label, onClick}) => (
								<RoundButton key={icon} icon={icon} tooltipText={label} onClick={onClick} />
							))}
						</ActionBar>
					</div>
				)}
			</div>
		);
	}
);

MediaControls.displayName = 'MediaControls';
