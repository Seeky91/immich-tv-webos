import {readdirSync, readFileSync, statSync} from 'fs';
import {join} from 'path';
import * as ts from 'typescript';

const HAS_WORD = /\p{L}{2}/u;
const HAS_WORDS = /\p{L}{2} \p{L}{2}/u;
// Attributes and properties whose value the user reads, or hears.
const TEXT_NAME = /^(title|subtitle|label|message|placeholder|alt|aria-label|aria-valuetext)$|(Text|Title|Hint|Label|Message)$/;
// The same in every language.
const UNTRANSLATED = ['Immich', 'http(s)://…'];

const childrenOf = (node: ts.Node): ts.Node[] => {
	const children: ts.Node[] = [];
	ts.forEachChild(node, (child) => void children.push(child));
	return children;
};

/** The literals an expression can give as they are: 'a' and 'b' in `isOpen ? 'a' : 'b'`, nothing in `t('a')`. */
const literalsIn = (node: ts.Node | undefined): string[] => {
	if (!node) return [];
	if (ts.isStringLiteralLike(node)) return [node.text];
	if (ts.isTemplateExpression(node)) return [node.head.text, ...node.templateSpans.flatMap((span) => [...literalsIn(span.expression), span.literal.text])];
	if (ts.isConditionalExpression(node)) return [node.whenTrue, node.whenFalse].flatMap(literalsIn);
	if (ts.isBinaryExpression(node)) return [node.left, node.right].flatMap(literalsIn);
	if (ts.isParenthesizedExpression(node) || ts.isJsxExpression(node)) return literalsIn(node.expression);
	return [];
};

// `<Icon>picture</Icon>` names a drawing.
const isInIcon = ({parent}: ts.Node) => ts.isJsxElement(parent) && parent.openingElement.tagName.getText() === 'Icon';
// Written for whoever reads the console.
const isTechnical = (node: ts.Node) =>
	(ts.isNewExpression(node) && node.expression.getText().endsWith('Error')) ||
	(ts.isCallExpression(node) && /^(console\.\w+|unexpectedAnswer)$/.test(node.expression.getText()));

function findTexts(node: ts.Node): string[] {
	if (isTechnical(node) || ts.isImportDeclaration(node)) return [];
	let texts: string[] = [];
	if (ts.isJsxText(node) && !isInIcon(node)) texts = [node.text];
	else if (ts.isJsxExpression(node) && !ts.isJsxAttribute(node.parent) && !isInIcon(node)) texts = literalsIn(node);
	else if ((ts.isJsxAttribute(node) || ts.isPropertyAssignment(node)) && TEXT_NAME.test(node.name.getText().replace(/'/g, ''))) texts = literalsIn(node.initializer);
	else if (ts.isStringLiteralLike(node) || ts.isTemplateExpression(node)) texts = literalsIn(node).filter((text) => HAS_WORDS.test(text));
	return [...texts.map((text) => text.trim()).filter((text) => HAS_WORD.test(text) && !UNTRANSLATED.includes(text)), ...childrenOf(node).flatMap(findTexts)];
}

// The extension matters: `<T>(a: T) => a` is a component to a .tsx file.
const findHardCodedTexts = (code: string, path = 'file.tsx'): string[] => [...new Set(findTexts(ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true)))];

const sourcesIn = (dir: string): string[] =>
	readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		return statSync(path).isDirectory() ? sourcesIn(path) : /(?<!\.test)\.tsx?$/.test(name) ? [path] : [];
	});

test.each([
	['<p>Loading…</p>', 'Loading…'],
	['<p>{isOpen ? t("close") : `Open ${name}`}</p>', 'Open'],
	['<Button tooltipText="Exit" />', 'Exit'],
	['<Button aria-label={name || "Exit"} />', 'Exit'],
	['const tab = {label: "Photos"}', 'Photos'],
	['setError("Please try again")', 'Please try again'],
])('finds the text in %s', (code, text) => expect(findHardCodedTexts(code)).toEqual([text]));

test.each([
	'<Icon size="tiny">play</Icon>',
	'<p className="big">{t("loading")} • {count}</p>',
	'console.error("could not store it")',
	'throw new Error("must be inside a provider")',
])('has nothing to say about %s', (code) => expect(findHardCodedTexts(code)).toEqual([]));

test('every text of the app is in src/i18n', () => {
	const found = sourcesIn('src')
		.filter((path) => !path.startsWith(join('src', 'i18n')))
		.flatMap((path) => findHardCodedTexts(readFileSync(path, 'utf8'), path).map((text) => `${path}: ${text}`));
	expect(found).toEqual([]);
});
