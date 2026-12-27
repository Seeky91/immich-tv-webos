import type {messages} from './en';

type Source = typeof messages;
export type MessageKey = keyof Source;

/** The names between braces in a text: 'count' | 'found' for "{found} of {count} albums". */
type Names<Text> = Text extends `${string}{${infer Name}}${infer Rest}` ? Name | Names<Rest> : never;
type NamesIn<Message> = Message extends string ? Names<Message> : Names<Message[keyof Message]>;

type Params<Message> = [NamesIn<Message>] extends [never]
	? []
	: [params: {[Name in NamesIn<Message>]: Message extends string ? string | number : Name extends 'count' ? number : string | number}];

export type Translate = <Key extends MessageKey>(key: Key, ...params: Params<Source[Key]>) => string;

/** The keys of the texts that take no parameter: what a table of labels can hold. */
export type LabelKey = {[Key in MessageKey]: Params<Source[Key]> extends [] ? Key : never}[MessageKey];

/** A text in which every one of these names stands between braces. */
type Holding<Name extends string> = (
	Name extends string ? (text: `${string}{${Name}}${string}`) => void : never
) extends (text: infer All) => void
	? All
	: never;
type Translated<Text> = [Names<Text>] extends [never] ? string : Holding<Names<Text>>;

/** The texts of a language: all of the English keys, each with all of its parameters, or it doesn't compile. */
export type Messages = {
	readonly [Key in MessageKey]: Source[Key] extends string
		? Translated<Source[Key]>
		: {readonly [Form in keyof Source[Key]]: Translated<Source[Key][Form]>} & {
				/** For a language with a third form, such as Polish: see `isFew`. */
				readonly few?: Translated<Source[Key][keyof Source[Key]]>;
			};
};

/** `weekday` starts at 0 on Sunday and `month` at 0 in January, like those of `Date`. */
export interface CalendarDay {
	weekday: number;
	day: number;
	month: number;
	year: number;
}

export interface LanguagePack {
	/** Its own name for itself, as shown in the settings. */
	name: string;
	/** What Enact runs in when the TV is set to another language. */
	locale: string;
	messages: Messages;
	isSingular: (count: number) => boolean;
	/** Whether a count takes the `few` form of a text, if it has one. */
	isFew?: (count: number) => boolean;
	thousandsSeparator: string;
	decimalSeparator: string;
	/** Short names, January first. */
	months: readonly string[];
	/** The date of the photo on screen. */
	formatDate: (day: CalendarDay) => string;
	/** The heading of a day among the photos. */
	formatDay: (day: CalendarDay, isThisYear: boolean) => string;
	/** Immich's country names, which are in English. One left out is shown as it comes. */
	countries: Readonly<Record<string, string>>;
	/** What Sandstone's own components show or have read aloud, by their English text. */
	sandstone: Readonly<Record<string, string>>;
}
