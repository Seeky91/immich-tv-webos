import React, {useCallback, useMemo, useState} from 'react';
import Icon from '@enact/sandstone/Icon';
import Spotlight from '@enact/spotlight';
import {spotlightDefaultClass} from '@enact/spotlight/SpotlightContainerDecorator';
import {SETTINGS_CATEGORIES_SPOTLIGHT_ID} from '../../components/OptionPills/OptionPills';
import {useFocusOnVisit} from '../../hooks/useFocusOnVisit';
import {SLIDESHOW_INTERVALS_S, useSlideshowSettings} from '../../hooks/useSlideshowSettings';
import {useWebOSKeys} from '../../hooks/useWebOSKeys';
import {LANGUAGE_PREFERENCES, LANGUAGES, setLanguagePreference, useLanguagePreference, useT, type LabelKey} from '../../i18n';
import {reducedMotion} from '../../utils/reducedMotion';
import {HOUR_CYCLES, hourCycle, partnerPhotos, photoDetails, THUMBNAIL_SIZES, thumbnailSize, videoAutoplay, type ThumbnailSize} from '../../utils/settings';
import {createSpotlightContainer, forceFocus, SpottableDiv} from '../../utils/spotlight';
import {useStoreValue} from '../../utils/valueStore';
import type {SlideshowOrder} from '../../domain/slideshow';
import {AboutSettings} from './AboutSettings';
import {ActionRow, ChoiceRow, SettingsGroup, SwitchRow} from './SettingsRows';
import css from './SettingsPanel.module.less';

type Category = 'accounts' | 'display' | 'slideshow' | 'language' | 'about';

const CATEGORIES: readonly {id: Category; icon: string; labelKey: LabelKey}[] = [
	{id: 'accounts', icon: 'profile', labelKey: 'accounts'},
	{id: 'display', icon: 'picture', labelKey: 'settingsDisplay'},
	{id: 'slideshow', icon: 'play', labelKey: 'slideshow'},
	{id: 'language', icon: 'language', labelKey: 'settingsLanguage'},
	{id: 'about', icon: 'info', labelKey: 'settingsAbout'},
];

const OPTIONS_SPOTLIGHT_ID = 'settings-options';
const CategoryList = createSpotlightContainer({enterTo: 'default-element', leaveFor: {right: `@${OPTIONS_SPOTLIGHT_ID}`, up: '', down: ''}});
const OptionList = createSpotlightContainer({enterTo: 'last-focused', leaveFor: {left: `@${SETTINGS_CATEGORIES_SPOTLIGHT_ID}`, right: '', up: '', down: ''}});

const enterOptions = () => forceFocus(OPTIONS_SPOTLIGHT_ID);
const backToCategories = () => forceFocus(SETTINGS_CATEGORIES_SPOTLIGHT_ID);

const SIZE_LABELS: Record<ThumbnailSize, LabelKey> = {small: 'settingsSizeSmall', medium: 'settingsSizeMedium', large: 'settingsSizeLarge'};

const DisplaySettings: React.FC = () => {
	const t = useT();
	const size = useStoreValue(thumbnailSize);
	const autoPlays = useStoreValue(videoAutoplay);
	const handlePlayback = useCallback((when: 'auto' | 'ok') => videoAutoplay.set(when === 'auto'), []);
	return (
		<>
			<SettingsGroup title={t('menuPhotos')}>
				<ChoiceRow
					title={t('settingsSize')}
					hint={t('settingsSizeHint')}
					options={THUMBNAIL_SIZES.map((value) => ({value, label: t(SIZE_LABELS[value])}))}
					value={size}
					onChange={thumbnailSize.set}
				/>
				<SwitchRow title={t('settingsPartners')} hint={t('settingsPartnersHint')} store={partnerPhotos} />
			</SettingsGroup>
			<SettingsGroup title={t('settingsViewer')}>
				<SwitchRow title={t('settingsDetails')} hint={t('settingsDetailsHint')} store={photoDetails} />
				<ChoiceRow
					title={t('settingsVideos')}
					hint={t(autoPlays ? 'settingsVideosAutoHint' : 'settingsVideosOkHint')}
					options={[
						{value: 'auto', label: t('settingsVideosAuto')},
						{value: 'ok', label: t('settingsVideosOk')},
					]}
					value={autoPlays ? 'auto' : 'ok'}
					onChange={handlePlayback}
				/>
				<SwitchRow title={t('settingsMotion')} hint={t('settingsMotionHint')} store={reducedMotion} />
			</SettingsGroup>
		</>
	);
};

const SlideshowSettings: React.FC = () => {
	const t = useT();
	const [{intervalSeconds, order}, updateSettings] = useSlideshowSettings();
	const handleInterval = useCallback((seconds: string) => updateSettings({intervalSeconds: Number(seconds)}), [updateSettings]);
	const handleOrder = useCallback((next: SlideshowOrder) => updateSettings({order: next}), [updateSettings]);
	return (
		<SettingsGroup>
			<ChoiceRow
				title={t('settingsInterval')}
				options={SLIDESHOW_INTERVALS_S.map((seconds) => ({
					value: String(seconds),
					label: seconds < 60 ? t('slideshowSeconds', {seconds}) : t('slideshowMinutes', {minutes: seconds / 60}),
				}))}
				value={String(intervalSeconds)}
				onChange={handleInterval}
			/>
			<ChoiceRow
				title={t('settingsOrder')}
				hint={t('settingsOrderHint')}
				options={[
					{value: 'sequential', label: t('settingsOrderSequential')},
					{value: 'shuffle', label: t('settingsOrderShuffle')},
				]}
				value={order}
				onChange={handleOrder}
			/>
		</SettingsGroup>
	);
};

const LanguageSettings: React.FC = () => {
	const t = useT();
	const language = useLanguagePreference();
	const cycle = useStoreValue(hourCycle);
	return (
		<SettingsGroup>
			<ChoiceRow
				title={t('settingsLanguageChoice')}
				options={LANGUAGE_PREFERENCES.map((value) => ({value, label: value === 'tv' ? t('settingsLanguageTv') : LANGUAGES[value].name}))}
				value={language}
				onChange={setLanguagePreference}
			/>
			<ChoiceRow
				title={t('settingsHours')}
				hint={t('settingsHoursHint')}
				options={HOUR_CYCLES.map((value) => ({value, label: t('settingsHoursChoice', {hours: value})}))}
				value={cycle}
				onChange={hourCycle.set}
			/>
		</SettingsGroup>
	);
};

interface CategoryTabProps {
	category: (typeof CATEGORIES)[number];
	isActive: boolean;
	onSelect: (id: Category) => void;
}

const CategoryTab: React.FC<CategoryTabProps> = ({category: {id, icon, labelKey}, isActive, onSelect}) => {
	const t = useT();
	// Not under the cursor of a Magic Remote: on its way to the options, it crosses the other categories.
	const handleFocus = useCallback(() => {
		if (!Spotlight.getPointerMode()) onSelect(id);
	}, [onSelect, id]);
	const handleClick = useCallback(() => {
		onSelect(id);
		if (!Spotlight.getPointerMode()) enterOptions();
	}, [onSelect, id]);
	return (
		<SpottableDiv
			className={isActive ? `${css.category} ${css.active} ${spotlightDefaultClass}` : css.category}
			role="tab"
			aria-selected={isActive}
			onFocus={handleFocus}
			onClick={handleClick}
		>
			<Icon size="small" className={css.categoryIcon}>
				{icon}
			</Icon>
			{t(labelKey)}
		</SpottableDiv>
	);
};

interface SettingsPanelProps {
	onOpenAccount: () => void;
}

const SettingsPanel: React.FC<SettingsPanelProps> = ({onOpenAccount}) => {
	const t = useT();
	const [category, setCategory] = useState<Category>('accounts');
	const [isInOptions, setIsInOptions] = useState(false);
	const handleOptionsFocus = useCallback(() => setIsInOptions(true), []);
	const handleOptionsBlur = useCallback(() => setIsInOptions(false), []);
	useWebOSKeys({onBack: isInOptions ? backToCategories : undefined});
	useFocusOnVisit(true);

	const hasNote = category !== 'accounts' && category !== 'about';
	const options = useMemo(() => {
		switch (category) {
			case 'accounts':
				return (
					<SettingsGroup>
						<ActionRow title={t('settingsManageAccounts')} hint={t('settingsManageAccountsHint')} onClick={onOpenAccount} />
					</SettingsGroup>
				);
			case 'display':
				return <DisplaySettings />;
			case 'slideshow':
				return <SlideshowSettings />;
			case 'language':
				return <LanguageSettings />;
			case 'about':
				return <AboutSettings />;
		}
	}, [category, onOpenAccount, t]);

	return (
		<div className={css.page}>
			<h1 className={css.title}>{t('menuSettings')}</h1>
			<div className={css.columns}>
				<CategoryList spotlightId={SETTINGS_CATEGORIES_SPOTLIGHT_ID} className={css.categories} role="tablist" aria-orientation="vertical">
					{CATEGORIES.map((item) => (
						<CategoryTab key={item.id} category={item} isActive={item.id === category} onSelect={setCategory} />
					))}
				</CategoryList>
				<OptionList spotlightId={OPTIONS_SPOTLIGHT_ID} className={css.options} role="tabpanel" onFocus={handleOptionsFocus} onBlur={handleOptionsBlur}>
					{options}
					{hasNote && <div className={css.note}>{t('settingsNote')}</div>}
				</OptionList>
			</div>
		</div>
	);
};

export default SettingsPanel;
