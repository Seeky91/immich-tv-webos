/* global ENACT_PACK_ISOMORPHIC */
import './polyfills';
import './utils/localeCache';
import React from 'react';
import {createRoot, hydrateRoot} from 'react-dom/client';

import App from './App/App';
import {useEnactLocale} from './i18n/enact';

// `locale` goes to Enact, but is missing from the types of ThemeDecorator.
const EnactApp = App as React.ComponentType<{locale: string}>;
const LocalizedApp: React.FC = () => <EnactApp locale={useEnactLocale()} />;

const appElement = <LocalizedApp />;

if (typeof window !== 'undefined') {
	const rootElement = document.getElementById('root');
	if (rootElement) {
		if (ENACT_PACK_ISOMORPHIC) {
			hydrateRoot(rootElement, appElement);
		} else {
			createRoot(rootElement).render(appElement);
		}
	}
}

export default appElement;
