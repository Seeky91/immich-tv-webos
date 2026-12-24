const native = Storage.prototype.setItem;
afterEach(() => {
	Storage.prototype.setItem = native;
	localStorage.clear();
});

const install = () => jest.isolateModules(() => require('./localeCache'));

test('what is stored still is', () => {
	install();
	localStorage.setItem('ENACT-ILIB-CACHE-ID', '1');
	localStorage.setItem('immich_accounts', '2');
	expect([localStorage.getItem('ENACT-ILIB-CACHE-ID'), localStorage.getItem('immich_accounts')]).toEqual(['1', '2']);
});

test('a storage that refuses to write does not keep the texts from loading, and the app hears of it for its own data', () => {
	Storage.prototype.setItem = () => { throw new Error('QuotaExceededError'); };
	install();
	// Enact's own loader, as it is shipped.
	const {default: Loader} = jest.requireActual('@enact/i18n/src/Loader');
	const loader = new Loader();
	expect(() => loader._validateCache()).not.toThrow();
	expect(() => localStorage.setItem('ENACT-ILIB-node_modules/ilib/locale/sysres.json', '{}')).not.toThrow();
	expect(() => localStorage.setItem('immich_accounts', '{}')).toThrow('QuotaExceededError');
});

export {};
