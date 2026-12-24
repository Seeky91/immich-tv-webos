import {AuthMethod, type AuthConfig} from './types';

export class APIError extends Error {
	public status?: number;
	// The reason Immich gives in the body of an error.
	public detail?: string;
	// The server accepted the request but its answer is not Immich's: another site, a sign-in page in front of it…
	public isUnexpectedAnswer = false;

	constructor(message: string, status?: number, detail?: string) {
		super(message);
		this.name = 'APIError';
		this.status = status;
		this.detail = detail;
	}
}

export function unexpectedAnswer(message: string): APIError {
	const error = new APIError(message);
	error.isUnexpectedAnswer = true;
	return error;
}

async function readDetail(response: Response): Promise<string | undefined> {
	try {
		const {message} = JSON.parse(await response.text());
		return typeof message === 'string' ? message : undefined;
	} catch {
		return undefined;
	}
}

// Root of the API for an address as the user typed it.
export function apiBaseUrl(address: string): string {
	const normalized = address.trim().replace(/\/+$/, '');
	return normalized.endsWith('/api') ? normalized : `${normalized}/api`;
}

export class APIClient {
	private baseUrl: string;
	private authConfig: AuthConfig;
	private onUnauthorized?: () => void;
	private isClosed = false;
	private readonly underWay = new Set<AbortController>();

	constructor(config: AuthConfig, onUnauthorized?: () => void) {
		this.onUnauthorized = onUnauthorized;
		this.baseUrl = apiBaseUrl(config.baseUrl);
		this.authConfig = config;
	}

	/**
	 * Sends nothing from now on, neither the second try of a request that failed nor the next page of a search, and
	 * interrupts what is under way: Chromium holds back a request to an address it is still waiting for, be it for
	 * another account. Except on webOS 4, whose Chromium can't interrupt a fetch.
	 */
	public close(): void {
		this.isClosed = true;
		this.underWay.forEach((request) => request.abort());
	}

	private getHeaders(): HeadersInit {
		const headers: Record<string, string> = {
			'Content-Type': 'application/json',
			Accept: 'application/json',
		};
		switch (this.authConfig.method) {
			case AuthMethod.USER_CREDENTIALS:
				if (this.authConfig.accessToken) headers.Authorization = `Bearer ${this.authConfig.accessToken}`;
				break;
			case AuthMethod.API_KEY:
				headers['x-api-key'] = this.authConfig.apiKey;
				break;
		}
		return headers;
	}

	private getMediaAuthParam(): {name: string; value: string} {
		return this.authConfig.method === AuthMethod.USER_CREDENTIALS ? {name: 'sessionKey', value: this.authConfig.accessToken || ''} : {name: 'apiKey', value: this.authConfig.apiKey};
	}

	// Media URLs carry auth as a query param so <img>/<video> tags load them directly.
	private buildMediaUrl(path: string): string {
		const {name, value} = this.getMediaAuthParam();
		const sep = path.includes('?') ? '&' : '?';
		return `${this.baseUrl}${path}${sep}${name}=${value}`;
	}

	public async fetch<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
		const url = `${this.baseUrl}${endpoint}`;
		const method = options.method || 'GET';
		if (this.isClosed) throw new APIError('This account is no longer open');
		const {signal} = options;
		// The next page of a list, for one: Chromium 53 cannot interrupt a request, and would send this one all the same.
		if (signal?.aborted) throw new APIError('Nobody waits for this answer any more');

		const request = new AbortController();
		const interrupt = () => request.abort();
		signal?.addEventListener('abort', interrupt);
		this.underWay.add(request);
		try {
			const response = await fetch(url, {
				...options,
				signal: request.signal,
				headers: {...this.getHeaders(), ...options.headers},
			});
			if (!response.ok) {
				console.error(`[API] ${method} ${url} failed with ${response.status}: ${response.statusText}`);
				if (response.status === 401 && !this.isClosed) this.onUnauthorized?.();
				throw new APIError(`API request failed: ${response.statusText}`, response.status, await readDetail(response));
			}

			const text = await response.text();
			if (!text) return {} as T;
			try {
				return JSON.parse(text);
			} catch {
				throw unexpectedAnswer(`Not a JSON answer: ${text.slice(0, 80)}`);
			}
		} catch (error) {
			if (error instanceof APIError) {
				throw error;
			}
			console.error(`[API] ${method} ${url} network error:`, error);
			throw new APIError(`Network error: ${error instanceof Error ? error.message : 'Unknown error'}`);
		} finally {
			signal?.removeEventListener('abort', interrupt);
			this.underWay.delete(request);
		}
	}

	// Immich v3 serves the unedited original (ignoring crops/rotations) unless edited=true.
	public getThumbnailUrl(assetId: string, size: 'preview' | 'thumbnail' = 'thumbnail'): string {
		return this.buildMediaUrl(`/assets/${assetId}/thumbnail?size=${size}&edited=true`);
	}

	public getFaceThumbnailUrl(personId: string): string {
		return this.buildMediaUrl(`/people/${personId}/thumbnail`);
	}

	public getVideoPlaybackUrl(assetId: string): string {
		return this.buildMediaUrl(`/assets/${assetId}/video/playback`);
	}
}
