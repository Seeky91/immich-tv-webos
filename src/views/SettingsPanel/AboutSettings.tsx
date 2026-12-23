import React, {useCallback, useState} from 'react';
import {useServerCheck} from '../../hooks/useServerCheck';
import {useT} from '../../i18n';
import {ActionRow, InfoRow, SettingsGroup} from './SettingsRows';
import appInfo from '../../../webos-meta/appinfo.json';

const PROJECT_ADDRESS = 'github.com/Seeky91/immich-tv-webos';
const HELP_ADDRESS = 'github.com/Seeky91/immich-tv-webos/issues';

export const AboutSettings: React.FC = () => {
	const t = useT();
	const {serverVersion, status, check} = useServerCheck();
	const [hasAsked, setHasAsked] = useState(false);
	const handleCheck = useCallback(() => {
		setHasAsked(true);
		void check();
	}, [check]);
	return (
		<>
			<SettingsGroup title={t('settingsServer')}>
				<ActionRow title={t('settingsTest')} status={status} isStatusSpoken={hasAsked} onClick={handleCheck} />
				<InfoRow title={t('settingsServerVersion')} value={serverVersion ?? '–'} />
			</SettingsGroup>
			<SettingsGroup title={t('settingsApp')}>
				<InfoRow title={t('settingsAppVersion')} hint={t('settingsUnofficial')} value={appInfo.version} />
				<InfoRow title={t('settingsProject')} hint={t('settingsProjectHint')} value={PROJECT_ADDRESS} />
				<InfoRow title={t('settingsHelp')} hint={t('settingsHelpHint')} value={HELP_ADDRESS} />
				<InfoRow title={t('settingsLicenses')} hint={t('settingsLicensesHint')} />
			</SettingsGroup>
		</>
	);
};
