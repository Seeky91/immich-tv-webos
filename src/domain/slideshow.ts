import {monthKey, timelineDate} from './transforms';
import type {PhotoRepository} from './PhotoRepository';
import type {DayGroup, RandomScope, TimelineAsset, TimelineBucket, TimelineScope} from './types';
import {withDeadline} from '../utils/deadline';

export type SlideshowOrder = 'sequential' | 'shuffle';

// Next batch of candidates; null means the source is exhausted for good.
type BatchSource = () => Promise<TimelineAsset[] | null>;

/** How long the slideshow waits for the server, or for a photo: without any answer, nothing else would make it go on. */
export const SLIDESHOW_DEADLINE_MS = 30 * 1000;
// How long an answer that is late may still serve.
const LATE_ANSWER_MS = 4 * SLIDESHOW_DEADLINE_MS;

const HISTORY_LIMIT = 500;
const RANDOM_BATCH_SIZE = 50;
const SHUFFLED_MONTHS_PER_BATCH = 6;

const isImage = (asset: TimelineAsset) => asset.type === 'IMAGE';

/**
 * Past its deadline a batch is a failure, for it may never come, and the next attempt asks for the one after it. If it was
 * only late, it is given then, first.
 */
function withLateBatches(pull: BatchSource): BatchSource {
	let expected: ReturnType<BatchSource>[] = [];
	const forget = (batch: ReturnType<BatchSource>) => {
		expected = expected.filter((other) => other !== batch);
	};
	return async () => {
		const asked = pull();
		expected.push(asked);
		asked.catch(() => forget(asked));
		const first = await withDeadline(SLIDESHOW_DEADLINE_MS, () => Promise.race(expected.map((batch) => batch.then((assets) => ({batch, assets})))));
		forget(first.batch);
		return first.assets;
	};
}

/** Endless image sequence with a bounded back-history, fed batch by batch from a source. */
export class SlideshowPlaylist {
	private history: TimelineAsset[] = [];
	// Positions count from the very first photo, the oldest ones being dropped from the history.
	private dropped = 0;
	private position = -1;
	private queue: TimelineAsset[] = [];
	private filling: Promise<TimelineAsset | null> | null = null;
	private isStopped = false;

	constructor(private readonly pull: BatchSource) {}

	// Nobody watches anymore: a source still looking for a photo asks for nothing more.
	stop(): void {
		this.isStopped = true;
	}

	// Resolves the upcoming asset without moving, so it can be preloaded during the dwell.
	peek(): Promise<TimelineAsset | null> {
		return this.at(this.position + 1);
	}

	next(): Promise<TimelineAsset | null> {
		return this.moveTo(this.position + 1);
	}

	previous(): Promise<TimelineAsset | null> {
		return this.hasPrevious() ? this.moveTo(this.position - 1) : Promise.resolve(null);
	}

	/** Back to a photo already given: those after it come again. */
	returnTo(id: string): void {
		const index = this.indexOf(id);
		if (index >= 0) this.position = this.dropped + index;
	}

	/** Whether there is one to go back to, from this photo or else from the last one asked for. */
	hasPrevious(id?: string): boolean {
		return id === undefined ? this.position > this.dropped : this.indexOf(id) > 0;
	}

	private indexOf(id: string): number {
		let index = this.position - this.dropped;
		while (index >= 0 && this.history[index]?.id !== id) index--;
		return index;
	}

	// Moves at once, even if the photo is still on its way: the next key counts from there.
	private async moveTo(position: number): Promise<TimelineAsset | null> {
		this.position = position;
		let asset: TimelineAsset | null = null;
		try {
			asset = await this.at(position);
			return asset;
		} finally {
			// No photo came: back to the last one there is.
			if (!asset) this.position = Math.min(this.position, this.dropped + this.history.length - 1);
		}
	}

	private async at(position: number): Promise<TimelineAsset | null> {
		while (position >= this.dropped + this.history.length) {
			if (!(await this.fill())) return null;
		}
		return this.history[position - this.dropped] ?? null;
	}

	private fill(): Promise<TimelineAsset | null> {
		if (!this.filling) {
			this.filling = this.take()
				.then((asset) => {
					if (asset) this.history.push(asset);
					if (this.history.length > HISTORY_LIMIT) {
						this.history.shift();
						this.dropped++;
					}
					return asset;
				})
				.finally(() => {
					this.filling = null;
				});
		}
		return this.filling;
	}

	private async take(): Promise<TimelineAsset | null> {
		while (!this.isStopped) {
			const asset = this.queue.shift();
			if (asset) return asset;
			const batch = await this.pull();
			if (!batch) return null;
			this.queue = batch.filter(isImage);
		}
		return null;
	}
}

function shuffled<T>(items: T[]): T[] {
	const copy = items.slice();
	for (let i = copy.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[copy[i], copy[j]] = [copy[j]!, copy[i]!];
	}
	return copy;
}

function listSource(assets: TimelineAsset[], startIndex: number, order: SlideshowOrder): BatchSource {
	if (!assets.some(isImage)) return () => Promise.resolve(null);
	if (order === 'shuffle') return () => Promise.resolve(shuffled(assets));
	let first = true;
	return () => {
		const batch = first ? assets.slice(startIndex + 1) : assets;
		first = false;
		return Promise.resolve(batch);
	};
}

function timelineSource(buckets: TimelineBucket[], fetchMonth: (timeBucket: string) => Promise<DayGroup[]>, start: TimelineAsset | null): BatchSource {
	let index = start ? Math.max(0, buckets.findIndex((b) => monthKey(b.timeBucket) === monthKey(timelineDate(start)))) : 0;
	let skipThrough = start?.id;
	const withoutImages = new Set<string>();
	return async () => {
		// The scope only holds videos. The answers themselves can't be counted: late ones come several at a time.
		if (buckets.every(({timeBucket}) => withoutImages.has(timeBucket))) return null;
		const bucket = buckets[index % buckets.length]!;
		index++;
		// Only for the first month, which may come after the second one.
		const lastShown = skipThrough;
		skipThrough = undefined;
		const assets = (await fetchMonth(bucket.timeBucket)).flatMap((group) => group.assets);
		if (assets.some(isImage)) withoutImages.delete(bucket.timeBucket);
		else withoutImages.add(bucket.timeBucket);
		return lastShown ? assets.slice(assets.findIndex((asset) => asset.id === lastShown) + 1) : assets;
	};
}

// Months in a random order, read a few at a time as the photos go by: a large scope isn't read whole up front. The photos
// shown each time are drawn among all those read so far and not shown yet, so that the slideshow soon goes all over the
// scope, and shows each photo once before starting again.
function shuffledTimelineSource({allBuckets, fetchMonth}: SlideshowTimelineSource): BatchSource {
	let months: TimelineBucket[] = [];
	let unseen: TimelineAsset[] = [];
	let hasImages = true;
	const awaited = new Set<string>();
	return async () => {
		if (!months.length && !unseen.length) {
			// A full lap without a single image: the scope only holds videos.
			if (!hasImages) return null;
			months = shuffled(allBuckets);
			hasImages = false;
		}
		// A month that fails is left out until the next lap, unless there is nothing else to show. One that is late is drawn
		// from as soon as it comes, once even if the next lap has asked for it again.
		let failure: unknown = null;
		const fail = (error: unknown) => {
			failure = error;
		};
		const answers = months.splice(0, SHUFFLED_MONTHS_PER_BATCH).map(({timeBucket}) => {
			awaited.add(timeBucket);
			return fetchMonth(timeBucket).then((groups) => {
				if (awaited.delete(timeBucket)) unseen = unseen.concat(groups.flatMap((group) => group.assets).filter(isImage));
			}, fail);
		});
		await withDeadline(SLIDESHOW_DEADLINE_MS, () => Promise.all(answers)).catch(fail);
		unseen = shuffled(unseen);
		if (unseen.length || failure) hasImages = true;
		if (!unseen.length && failure) throw failure;
		return unseen.splice(0, RANDOM_BATCH_SIZE);
	};
}

function randomSource(repository: PhotoRepository, scope: RandomScope): BatchSource {
	return withLateBatches(async () => {
		const batch = await withDeadline(LATE_ANSWER_MS, (signal) => repository.searchRandomImages(scope, RANDOM_BATCH_SIZE, signal));
		return batch.length ? batch : null;
	});
}

function shuffleSource(repository: PhotoRepository, timeline: SlideshowTimelineSource): BatchSource {
	const {scope} = timeline;
	switch (scope.kind) {
		case 'main':
		case 'recent':
			// The server always draws among the photos of the partners too.
			return scope.withPartners ? randomSource(repository, scope) : shuffledTimelineSource(timeline);
		case 'album':
			// The server only draws among the user's own photos: it would leave out everyone else's.
			return scope.isShared ? shuffledTimelineSource(timeline) : randomSource(repository, scope);
		// The server would leave out the photos of someone that others have put in a shared album.
		case 'person':
		case 'favorites':
		case 'archive':
			return shuffledTimelineSource(timeline);
	}
}

// The start asset leads so a slideshow launched from the viewer opens on the photo being viewed.
function withLead(start: TimelineAsset | null, source: BatchSource): BatchSource {
	let lead = start && isImage(start) ? [start] : null;
	return () => {
		if (!lead) return source();
		const batch = lead;
		lead = null;
		return Promise.resolve(batch);
	};
}

export interface SlideshowTimelineSource {
	scope: TimelineScope;
	allBuckets: TimelineBucket[];
	fetchMonth: (timeBucket: string) => Promise<DayGroup[]>;
}

// Month-bucket timelines walk months in order or shuffle server-side (or locally, see shuffleSource);
// in-memory lists (search results, places) are walked or shuffled locally.
export interface SlideshowSource {
	timeline?: SlideshowTimelineSource;
	assets: TimelineAsset[];
}

interface PlaylistOptions extends SlideshowSource {
	order: SlideshowOrder;
	start: TimelineAsset | null;
	repository: PhotoRepository;
}

export function createSlideshowPlaylist({order, start, repository, timeline, assets}: PlaylistOptions): SlideshowPlaylist {
	let source: BatchSource;
	if (timeline) {
		const fetchMonth = (timeBucket: string) => withDeadline(LATE_ANSWER_MS, () => timeline.fetchMonth(timeBucket));
		if (order === 'sequential') source = withLateBatches(timelineSource(timeline.allBuckets, fetchMonth, start));
		else source = shuffleSource(repository, {...timeline, fetchMonth});
	} else {
		source = listSource(assets, start ? assets.findIndex((asset) => asset.id === start.id) : -1, order);
	}
	return new SlideshowPlaylist(withLead(start, source));
}
