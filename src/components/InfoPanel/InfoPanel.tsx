import React, {useLayoutEffect} from 'react';
import {useAssetInfo} from '../../hooks/useAssetInfo';
import {countryName, formatDecimal, useT} from '../../i18n';
import {formatAssetDateTime, formatFileSize, formatUtcOffset} from '../../utils/FormattingService';
import {hourCycle} from '../../utils/settings';
import {useStoreValue} from '../../utils/valueStore';
import type {TimelineAsset} from '../../domain/types';
import {Face} from '../Face/Face';
import {Glyph} from '../Glyph/Glyph';
import css from './InfoPanel.module.less';

interface RowProps {
	icon: string;
	title: string | null;
	/** Below the title. Those without a value are left out, and the whole row when nothing has one. */
	lines?: (string | null | undefined)[];
}

const Row: React.FC<RowProps> = ({icon, title, lines = []}) => {
	const known = lines.filter(Boolean);
	if (!title && !known.length) return null;
	return (
		<div className={css.row}>
			<div className={css.icon}>
				<Glyph name={icon} size={56} />
			</div>
			<div className={css.text}>
				{title && <div className={css.value}>{title}</div>}
				{known.map((line) => (
					<div key={line} className={css.detail}>{line}</div>
				))}
			</div>
		</div>
	);
};

interface InfoPanelProps {
	asset: TimelineAsset;
	/** What scrolls. */
	contentRef: React.RefObject<HTMLDivElement>;
}

/**
 * All about the photo or the video on screen. The date shows at once, the rest as the answers come in; what is unknown, or
 * refused to an API key, leaves neither a line nor an error. Nothing here takes the focus, so that left and right go on
 * turning the pages.
 */
export const InfoPanel: React.FC<InfoPanelProps> = ({asset, contentRef}) => {
	const t = useT();
	useStoreValue(hourCycle);
	const {details, albums} = useAssetInfo(asset.id);

	useLayoutEffect(() => {
		if (contentRef.current) contentRef.current.scrollTop = 0;
	}, [contentRef, asset.id]);

	const {date, time} = formatAssetDateTime(asset.localDateTime);
	const {utcOffset, state, description, camera, lens, fNumber, exposureTime, iso, focalLength, fileName, width, height, fileSize, people = []} = details ?? {};
	const country = details?.country ?? asset.country;
	const region = [details?.city ?? asset.city, state].filter(Boolean).join(', ');
	const exposure = [
		fNumber && t('infoAperture', {value: formatDecimal(fNumber)}),
		// "1/250", or "2.5" from one second up.
		exposureTime && t('infoExposure', {value: exposureTime.includes('/') ? exposureTime : formatDecimal(Number(exposureTime))}),
		iso && t('infoIso', {value: String(iso)}),
		focalLength && t('infoFocalLength', {value: formatDecimal(focalLength)}),
	].filter(Boolean);
	const file = [width && height && t('infoSize', {width: String(width), height: String(height)}), fileSize && formatFileSize(fileSize)].filter(Boolean);

	return (
		<div className={css.panel} role="region" aria-label={t('viewerInfo')}>
			<div ref={contentRef} className={css.content}>
				<div className={css.heading}>{t('viewerInfo')}</div>
				{description && <div className={css.description}>{description}</div>}
				<Row icon="scheduler" title={date} lines={[utcOffset == null ? time : `${time} (${formatUtcOffset(utcOffset)})`]} />
				<Row icon="location" title={region || null} lines={[country && countryName(country)]} />
				<Row icon="camera" title={camera ?? null} lines={[lens, exposure.join('   ')]} />
				<Row icon="picture" title={fileName ?? null} lines={[file.join(', ')]} />
				{people.length > 0 && (
					<>
						<div className={css.section}>{t('people')}</div>
						<div className={css.people}>
							{people.map(({id, name}) => (
								<div key={id} className={css.person}>
									<div className={css.face}>
										<Face personId={id} />
									</div>
									{name}
								</div>
							))}
						</div>
					</>
				)}
				{!!albums?.length && (
					<>
						<div className={css.section}>{t('menuAlbums')}</div>
						{albums.map(({id, albumName}) => (
							<div key={id} className={css.album}>
								<div className={css.icon}>
									<Glyph name="folder" size={56} />
								</div>
								<div className={css.text}>{albumName}</div>
							</div>
						))}
					</>
				)}
			</div>
			<div className={css.hint}>{t('infoClose')}</div>
		</div>
	);
};

InfoPanel.displayName = 'InfoPanel';
