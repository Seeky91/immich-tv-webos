import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bundledPackages } from './bundled-packages.mjs';

test('the packages of the app and those of the Enact CLI, each once', () => {
	assert.deepEqual(
		bundledPackages([
			'src/App/App.tsx',
			'webpack/bootstrap',
			'node_modules/react/index.js',
			'node_modules/react/cjs/react.production.min.js',
			'node_modules/@tanstack/query-core/build/modern/query.js',
			'node_modules/a/node_modules/b/index.js',
			'webpack://immich-tv-webos/./node_modules/@enact/sandstone/Button/Button.module.css?de5e',
			'_/opt/node/lib/node_modules/@enact/cli/config/polyfills.js',
			'_/opt/node/lib/node_modules/@enact/cli/node_modules/core-js/es/map.js',
			'javascript/opt/node/lib/opt/node/lib/node_modules/@enact/cli/node_modules/core-js/internals/export.js',
			'node_modules/@enact/opt/node/lib/node_modules/@enact/cli/node_modules/util/util.js',
		]),
		{
			app: ['node_modules/@enact/sandstone', 'node_modules/@tanstack/query-core', 'node_modules/a/node_modules/b', 'node_modules/react'],
			cli: ['.', 'node_modules/core-js', 'node_modules/util'],
		}
	);
});

test('a package it cannot place is an error, not left out', () => {
	assert.throws(() => bundledPackages(['_/opt/elsewhere/node_modules/left-pad/index.js']), /left-pad/);
});
