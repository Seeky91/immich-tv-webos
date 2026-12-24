import {countryKey, countryName, getLanguage, type Translate} from '../../i18n';
import {namedOrAll} from '../../domain/people';
import {monthKey} from '../../domain/transforms';
import type {AssetType, Person, PhotoSearch, Place, TimelineBucket} from '../../domain/types';
import {formatBucketMonth} from '../../utils/FormattingService';

/** One way of keeping only some of the photos. */
export type Filter =
	| {kind: 'person'; person: Person}
	| {kind: 'place'; city: string}
	| {kind: 'place'; countries: readonly string[]}
	// 'YYYY' or 'YYYY-MM'
	| {kind: 'date'; taken: string}
	| {kind: 'type'; type: AssetType};

export type FilterKind = Filter['kind'];

/** A choice in the panel of a filter. */
export interface FilterOption {
	key: string;
	label: string;
	/** Null: all the photos. */
	filter: Filter | null;
	/** How many choices it leads to, where that is told. */
	count?: number;
	/** What it leads to: the cities of a country, the months of a year. */
	details?: FilterOption[];
}

/** The same for two filters that keep the same photos. */
export function filterKey(filter: Filter | null | undefined): string {
	switch (filter?.kind) {
		case undefined:
			return 'any';
		case 'person':
			return `person:${filter.person.id}`;
		case 'place':
			return 'city' in filter ? `city:${filter.city}` : `country:${countryKey(filter.countries[0]!)}`;
		case 'date':
			return `date:${filter.taken}`;
		case 'type':
			return `type:${filter.type}`;
	}
}

// The shortest is the one people use: 'Ivory Coast' rather than 'Cote d'Ivoire', 'Vietnam' rather than 'Viet Nam'.
const countryLabel = (countries: readonly string[]): string => countryName(countries.reduce((a, b) => (b.length < a.length ? b : a)));

export function filterLabel(filter: Filter, t: Translate): string {
	switch (filter.kind) {
		case 'person':
			return filter.person.name || t('personUnnamed');
		case 'place':
			return 'city' in filter ? filter.city : countryLabel(filter.countries);
		case 'date':
			return filter.taken.length > 4 ? formatBucketMonth(filter.taken) : filter.taken;
		case 'type':
			return t(filter.type === 'VIDEO' ? 'videos' : 'menuPhotos');
	}
}

/** The filters once this one is chosen, or taken away. The last one chosen comes last. */
export function withFilter(filters: readonly Filter[], kind: FilterKind, filter: Filter | null): readonly Filter[] {
	const others = filters.filter((other) => other.kind !== kind);
	return filter ? [...others, filter] : others;
}

/** Null when there is nothing to look for. */
export function toPhotoSearch(text: string, filters: readonly Filter[]): PhotoSearch | null {
	if (!text && !filters.length) return null;
	const search: PhotoSearch = text ? {text} : {};
	for (const filter of filters) {
		if (filter.kind === 'person') search.personId = filter.person.id;
		else if (filter.kind === 'date') search.taken = filter.taken;
		else if (filter.kind === 'type') search.type = filter.type;
		else if ('city' in filter) search.city = filter.city;
		else search.countries = filter.countries;
	}
	return search;
}

const toOption = (filter: Filter, label: string, details?: FilterOption[]): FilterOption => ({key: filterKey(filter), label, filter, ...(details && {details})});

export const personOptions = (people: Person[]): FilterOption[] => namedOrAll(people).map((person) => toOption({kind: 'person', person}, person.name));

/** The countries, each once whatever names the server gives it, then the places that it puts in none. */
export function placeOptions(places: Place[], t: Translate): FilterOption[] {
	const countries = new Map<string, {names: string[]; cities: FilterOption[]}>();
	const others: FilterOption[] = [];
	for (const {city, country} of places) {
		const option = toOption({kind: 'place', city}, city);
		if (!country) {
			others.push(option);
			continue;
		}
		const key = countryKey(country);
		const known = countries.get(key) ?? {names: [], cities: []};
		if (known.names.indexOf(country) < 0) known.names.push(country);
		known.cities.push(option);
		countries.set(key, known);
	}
	const language = getLanguage();
	const byName = Array.from(countries.values())
		.map(({names, cities}) => {
			const filter: Filter = {kind: 'place', countries: names};
			return {...toOption(filter, countryLabel(names), [toOption(filter, t('filterCountry')), ...cities]), count: cities.length};
		})
		.sort((a, b) => a.label.localeCompare(b.label, language));
	return [...byName, ...others];
}

/** The years, and in each the months that have photos, the last ones first. */
export function dateOptions(buckets: TimelineBucket[], t: Translate): FilterOption[] {
	const years = new Map<string, FilterOption[]>();
	const months = buckets.map(({timeBucket}) => monthKey(timeBucket)).sort().reverse();
	for (const taken of months) {
		const year = taken.slice(0, 4);
		if (!years.has(year)) years.set(year, [toOption({kind: 'date', taken: year}, t('filterYear'))]);
		years.get(year)!.push(toOption({kind: 'date', taken}, formatBucketMonth(taken)));
	}
	return Array.from(years, ([year, details]) => toOption({kind: 'date', taken: year}, year, details));
}

export const typeOptions = (t: Translate): FilterOption[] => (['IMAGE', 'VIDEO'] as const).map((type) => toOption({kind: 'type', type}, filterLabel({kind: 'type', type}, t)));
