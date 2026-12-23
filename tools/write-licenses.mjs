#!/usr/bin/env node
// Writes dist/licenses.txt: the license of the app and those of everything it ships, whose texts must go with every copy.
// Fails the build when one can't be found, rather than shipping without it. Runs in pack-p.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';

const OUTPUT = 'dist/licenses.txt';
// Brought into the bundle by the Enact CLI itself: polyfills of the language and of two Node modules.
const FROM_ENACT_CLI = ['base64-js', 'buffer', 'core-js', 'ieee754', 'process'];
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

const run = (command, ...args) => execFileSync(command, args, { encoding: 'utf8' }).trim();

if (!existsSync('dist')) fail('dist/ not found: run enact pack -p first');
const [app, ...dependencies] = run('npm', 'ls', '--omit=dev', '--all', '--parseable').split('\n').map((dir) => resolve(dir));
const requireFromCli = createRequire(realpathSync(run('sh', '-c', 'command -v enact')));
const cliPackages = FROM_ENACT_CLI.map((name) => dirname(requireFromCli.resolve(`${name}/package.json`)));
const fonts = 'node_modules/@enact/sandstone/fonts';

const components = [
	componentIn(app),
	...[...dependencies, ...cliPackages].map(componentIn).sort((a, b) => a.title.localeCompare(b.title, 'en')),
	...readdirSync(fonts, { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
		.map(({ name }) => ({ title: `${name} (font)`, text: licenseIn(join(fonts, name)) ?? fail(`no license file for the font ${name}`) })),
];

const titlesByText = new Map();
for (const { title, text } of components) titlesByText.set(text, [...new Set([...(titlesByText.get(text) ?? []), title])]);

const RULE = '='.repeat(80);
writeFileSync(OUTPUT, [...titlesByText].map(([text, titles]) => `${RULE}\n${titles.join('\n')}\n${RULE}\n\n${text}\n`).join('\n'));
console.log(`[write-licenses] ${basename(OUTPUT)}: ${components.length} components, ${titlesByText.size} texts`);
