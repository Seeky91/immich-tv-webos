#!/usr/bin/env node
// Writes dist/licenses.txt: the license of the app and those of everything it ships, whose texts must go with every copy.
// The packages are those that the source map of the bundle names; it is then deleted: it is not to be shipped.
// Fails the build when a license can't be found, rather than shipping without it. Runs in pack-p, last.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { bundledPackages } from './bundled-packages.mjs';

const OUTPUT = 'dist/licenses.txt';
const SOURCE_MAP = 'dist/main.js.map';
// Published without their license file: that of another package has the same text, but for the copyright.
const WITHOUT_FILE = {
	'@enact/core': { sameAs: 'node_modules/@enact/sandstone' },
	'@enact/i18n': { sameAs: 'node_modules/@enact/sandstone' },
	'@enact/spotlight': { sameAs: 'node_modules/@enact/sandstone' },
	'@enact/ui': { sameAs: 'node_modules/@enact/sandstone' },
	'@enact/webos': { sameAs: 'node_modules/@enact/sandstone' },
	'qrcode-generator': { sameAs: '.', copyright: 'Copyright (c) 2009 Kazuhiko Arase' },
};

function fail(message) {
	console.error(`[write-licenses] FAILED: ${message}`);
	process.exit(1);
}

const licenseIn = (dir) => {
	const file = readdirSync(dir).find((name) => /^licen[cs]e(\.(md|txt))?$/i.test(name));
	return file && readFileSync(join(dir, file), 'utf8').replace(/\r\n/g, '\n').trim();
};

const componentIn = (dir) => {
	const { name, version, license } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
	const { sameAs, copyright } = WITHOUT_FILE[name] ?? {};
	const text = licenseIn(dir) ?? (sameAs && licenseIn(sameAs));
	if (!text) fail(`no license file in ${dir}`);
	return { title: license ? `${name} ${version} (${license})` : `${name} ${version}`, text: copyright ? text.replace(/^Copyright.*$/m, copyright) : text };
};

if (!existsSync(SOURCE_MAP)) fail(`${SOURCE_MAP} not found: run GENERATE_SOURCEMAP=true enact pack -p first`);
const packages = bundledPackages(JSON.parse(readFileSync(SOURCE_MAP, 'utf8')).sources);
if (!packages.app.includes('node_modules/react') || !packages.cli.length) fail(`${SOURCE_MAP} does not name the packages of the bundle`);

const cli = join(dirname(realpathSync(execFileSync('sh', ['-c', 'command -v enact'], { encoding: 'utf8' }).trim())), '..');
const fonts = 'node_modules/@enact/sandstone/fonts';

const components = [
	componentIn('.'),
	...[...packages.app, ...packages.cli.map((dir) => join(cli, dir))].map(componentIn).sort((a, b) => a.title.localeCompare(b.title, 'en')),
	...readdirSync(fonts, { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
		.map(({ name }) => ({ title: `${name} (font)`, text: licenseIn(join(fonts, name)) ?? fail(`no license file for the font ${name}`) })),
];

const titlesByText = new Map();
for (const { title, text } of components) titlesByText.set(text, [...new Set([...(titlesByText.get(text) ?? []), title])]);

const RULE = '='.repeat(80);
writeFileSync(OUTPUT, [...titlesByText].map(([text, titles]) => `${RULE}\n${titles.join('\n')}\n${RULE}\n\n${text}\n`).join('\n'));
console.log(`[write-licenses] ${basename(OUTPUT)}: ${components.length} components, ${titlesByText.size} texts`);
for (const map of [SOURCE_MAP, 'dist/main.css.map']) rmSync(map, { force: true });
