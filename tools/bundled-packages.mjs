// The npm packages whose code is in the bundle, whoever brought them in: the app, or the Enact CLI with its polyfills.
// Read from the sources that its source map lists. (Not from `enact pack --stats`: with some versions of webpack, the
// report leaves out the modules merged into others.)

const IN_CLI = /^.*\/node_modules\/@enact\/cli\//;
const IN_APP = /^(?:webpack:\/\/[^/]+\/)?(?:\.\/)?(?=node_modules\/)/;
const PACKAGE_DIR = /^(?:.*\/)?node_modules\/(?:@[^/]+\/)?[^/]+(?=\/)/;

/** Their directories, relative to that of the app or of the CLI. */
export function bundledPackages(sources) {
	const app = new Set();
	const cli = new Set();
	for (const source of sources) {
		// The CLI is outside the app, where the start of a path is not to be relied on: _/opt/node/lib/opt/node/lib/node_modules/…
		if (IN_CLI.test(source)) cli.add(PACKAGE_DIR.exec(source.replace(IN_CLI, ''))?.[0] ?? '.');
		else if (IN_APP.test(source)) app.add(PACKAGE_DIR.exec(source.replace(IN_APP, ''))[0]);
		else if (source.includes('node_modules/')) throw new Error(`a source from an unknown place: ${source}`);
	}
	return { app: [...app].sort(), cli: [...cli].sort() };
}
