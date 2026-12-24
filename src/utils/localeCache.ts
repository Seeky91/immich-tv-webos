// iLib keeps its locale files in localStorage as the app starts, and lets the error through when the storage is full or
// refuses to write: the screen would stay black. It does without. Only for its keys: the app has its own way with errors.
const ILIB_KEY = /^ENACT-ILIB-/;
const {setItem} = Storage.prototype;

Storage.prototype.setItem = function setItemOrDoWithout(key, value) {
	try {
		setItem.call(this, key, value);
	} catch (error) {
		if (!ILIB_KEY.test(key)) throw error;
	}
};

export {};
