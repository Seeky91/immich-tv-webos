import {createPreference} from './preference';

export type Rotation = 0 | 90 | 180 | 270;

const MAX_ENTRIES = 1000;

// Viewing preference only: rotations stay on this TV and are never written to the server.
const rotations = createPreference<Record<string, Rotation>>('immich_rotations', (saved) => JSON.parse(saved ?? '{}') ?? {}, JSON.stringify);

export function getRotation(assetId: string): Rotation {
	return rotations.get()[assetId] ?? 0;
}

export function rotateClockwise(assetId: string): Rotation {
	const map = {...rotations.get()};
	const next = ((getRotation(assetId) + 90) % 360) as Rotation;
	// Re-inserting keeps keys in recency order (UUID keys preserve insertion order), so the
	// oldest entries are the ones trimmed.
	delete map[assetId];
	if (next) map[assetId] = next;
	const ids = Object.keys(map);
	for (let i = 0; i < ids.length - MAX_ENTRIES; i++) delete map[ids[i]!];
	rotations.set(map);
	return next;
}
