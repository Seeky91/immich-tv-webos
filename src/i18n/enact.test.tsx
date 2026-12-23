import React from 'react';
import {act, render, screen} from '@testing-library/react';
import Input from '@enact/sandstone/Input';
import {existsSync, readdirSync, readFileSync, statSync} from 'fs';
import {dirname, join, resolve} from 'path';
import {LANGUAGES, setLanguagePreference} from './index';
import {useEnactLocale} from './enact';

afterEach(() => setLanguagePreference('tv'));

const SANDSTONE = resolve('node_modules/@enact/sandstone');

const sourcesIn = (dir: string): string[] =>
	readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		return statSync(path).isDirectory() ? sourcesIn(path) : /(?<!\.test)\.tsx?$/.test(name) ? [path] : [];
	});

/** The file a Sandstone module name leads to: a file, or the `main` of a folder. */
const locate = (path: string): string => {
	if (existsSync(`${path}.js`)) return `${path}.js`;
	if (!statSync(path).isDirectory()) return path;
	return resolve(path, JSON.parse(readFileSync(join(path, 'package.json'), 'utf8')).main);
};

/** Every Sandstone file that ends up in the app, from what src/ imports. */
const bundledSandstoneFiles = (): Set<string> => {
	const files = new Set<string>();
	const follow = (path: string) => {
		const file = locate(path);
		if (files.has(file) || !file.endsWith('.js')) return;
		files.add(file);
		for (const [, name] of readFileSync(file, 'utf8').matchAll(/require\("(\.[^"]+|@enact\/sandstone\/[^"]+)"\)/g)) {
			follow(name!.startsWith('.') ? resolve(dirname(file), name!) : resolve('node_modules', name!));
		}
	};
	for (const source of sourcesIn('src')) {
		for (const [, name] of readFileSync(source, 'utf8').matchAll(/from '@enact\/sandstone\/([^']+)'/g)) follow(join(SANDSTONE, name!));
	}
	return files;
};

describe('Sandstone', () => {
	it('has a translation for everything its components in the app can show or have read aloud', () => {
		const texts = new Set<string>();
		for (const file of bundledSandstoneFiles()) {
			for (const [, text] of readFileSync(file, 'utf8').matchAll(/_\$L\["default"\]\)\('((?:[^'\\]|\\.)*)'\)/g)) texts.add(text!);
		}
		expect(texts.size).toBeGreaterThan(20);
		expect([...texts].filter((text) => !LANGUAGES.fr.sandstone[text])).toEqual([]);
	});

	it('speaks the language of the app', () => {
		setLanguagePreference('fr');
		render(<Input placeholder="Nom" />);
		expect(screen.getByLabelText('Nom Champ de saisie')).toBeTruthy();
	});
});

describe('useEnactLocale', () => {
	it('keeps the locale of the TV unless the app is in another language', () => {
		const locales: string[] = [];
		const Probe = () => {
			locales.push(useEnactLocale());
			return null;
		};
		render(<Probe />);
		act(() => setLanguagePreference('fr'));
		act(() => setLanguagePreference('en'));
		expect(locales).toEqual(['en-US', 'fr-FR', 'en-US']);
	});
});
