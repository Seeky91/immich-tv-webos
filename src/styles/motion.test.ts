import {readdirSync, readFileSync, statSync} from 'fs';
import {join} from 'path';

const stylesIn = (dir: string): string[] =>
	readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		return statSync(path).isDirectory() ? stylesIn(path) : name.endsWith('.less') ? [path] : [];
	});

/** What moves whatever the user has chosen: 'file: declaration'. */
const findUnguardedMotion = (path: string, less: string): string[] => {
	const moves = less.match(/\b(transition|animation)\s*:(?!\s*none)[^;]+|:focus\s*\{[^{}]*\btransform\s*:\s*scale[^;]+/g) ?? [];
	return moves.map((declaration) => `${path}: ${declaration.replace(/\s+/g, ' ')}`);
};

test('finds what goes around the mixins', () => {
	const find = (less: string) => findUnguardedMotion('a.less', less);
	expect(find('.a { transition: color 1s; }')).toEqual(['a.less: transition: color 1s']);
	expect(find('.a { animation: fade 1s; }')).toEqual(['a.less: animation: fade 1s']);
	expect(find('.a { &:focus {\n\toutline: none;\n\ttransform: scale(1.1);\n} }')).toHaveLength(1);
	expect(find('.a { .motion(color 1s); transition: none; transform: scale(2); &:focus { .focus-growth(); } }')).toEqual([]);
});

test('all that moves stops for who wants less motion', () => {
	const files = stylesIn('src').filter((path) => !path.endsWith('_mixins.less'));
	expect(files.length).toBeGreaterThan(20);
	expect(files.flatMap((path) => findUnguardedMotion(path, readFileSync(path, 'utf8')))).toEqual([]);
});
