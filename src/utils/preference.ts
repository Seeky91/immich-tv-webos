import {createValueStore, type ValueStore} from './valueStore';

/**
 * A choice of the user, kept on this TV under `key`. `read` makes a valid value of whatever is stored, null when
 * nothing is. Without a storage, the choice still applies for the session.
 */
export function createPreference<T>(key: string, read: (saved: string | null) => T, write: (value: T) => string = String): ValueStore<T> {
	const readStorage = () => {
		try {
			return read(localStorage.getItem(key));
		} catch {
			return read(null);
		}
	};
	const store = createValueStore(readStorage());
	return {
		...store,
		set: (value) => {
			try {
				localStorage.setItem(key, write(value));
			} catch {
				// Applies until the app closes.
			}
			store.set(value);
		},
	};
}

/** One of a few choices, stored as it is. */
export const createChoice = <T extends string>(key: string, choices: readonly T[], initial: T): ValueStore<T> =>
	createPreference(key, (saved) => choices.find((choice) => choice === saved) ?? initial);

export const createSwitch = (key: string, isOnAtFirst: boolean): ValueStore<boolean> =>
	createPreference(key, (saved) => (saved === 'on' || saved === 'off' ? saved === 'on' : isOnAtFirst), (isOn) => (isOn ? 'on' : 'off'));
