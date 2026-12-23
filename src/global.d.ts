/// <reference types="react" />
/// <reference types="react-dom" />

declare const ENACT_PACK_ISOMORPHIC: boolean;

// The packages' own declarations of these two are not modules.
declare module '@enact/i18n' {
	const ilib: {getLocale: () => string};
	export default ilib;
}

declare module '@enact/sandstone/internal/$L' {
	export function setResBundle(bundle: {getString: (text: string) => string}): void;
}

declare module '*.module.less' {
	const classes: {[key: string]: string};
	export default classes;
}

declare module '*.less' {
	const content: {[key: string]: string};
	export default content;
}

declare module '*.png' {
	const value: string;
	export default value;
}

declare module '*.jpg' {
	const value: string;
	export default value;
}

declare module '*.jpeg' {
	const value: string;
	export default value;
}

declare module '*.webp' {
	const value: string;
	export default value;
}

declare module '*.svg' {
	const value: string;
	export default value;
}
