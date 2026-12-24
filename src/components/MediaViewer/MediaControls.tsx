import React, {useCallback} from 'react';
import Button from '@enact/sandstone/Button';
import {MediaInfo} from '../MediaInfo/MediaInfo';
import {RoundButton} from '../RoundButton';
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
					{showsDetails && <MediaInfo asset={asset} />}
					{position && <span className={chrome.pill}>{position}</span>}
				</div>

				{/* Pointer-only: the D-pad pages with left/right directly. */}
				{canGoPrev && (
					<Button
						icon="arrowlargeleft"
						aria-label={t('viewerPrevious')}
						backgroundOpacity="transparent"
						spotlightDisabled
						onClick={onPrev}
						className={`${css.navButton} ${css.navButtonLeft}`}
					/>
				)}
				{canGoNext && (
					<Button
						icon="arrowlargeright"
						aria-label={t('viewerNext')}
						backgroundOpacity="transparent"
						spotlightDisabled
						onClick={onNext}
						className={`${css.navButton} ${css.navButtonRight}`}
					/>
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
