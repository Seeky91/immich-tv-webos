import {AuthMethod, type AuthConfig} from './types';

export class APIError extends Error {
	public status?: number;

	constructor(message: string, status?: number) {
		super(message);
		this.name = 'APIError';
		this.status = status;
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

	constructor(config: AuthConfig, onUnauthorized?: () => void) {
		this.onUnauthorized = onUnauthorized;
		this.baseUrl = apiBaseUrl(config.baseUrl);
		this.authConfig = config;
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

		try {
			const response = await fetch(url, {
				...options,
				headers: {...this.getHeaders(), ...options.headers},
			});
			if (!response.ok) {
				console.error(`[API] ${method} ${url} failed with ${response.status}: ${response.statusText}`);
				if (response.status === 401) this.onUnauthorized?.();
				throw new APIError(`API request failed: ${response.statusText}`, response.status);
			}

			const text = await response.text();
			return text ? JSON.parse(text) : ({} as T);
		} catch (error) {
			if (error instanceof APIError) {
				throw error;
			}
			console.error(`[API] ${method} ${url} network error:`, error);
			throw new APIError(`Network error: ${error instanceof Error ? error.message : 'Unknown error'}`);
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
