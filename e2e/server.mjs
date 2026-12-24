// Serves dist/ and a fake Immich, on two origins like on a TV. The answers follow Immich 2.7.5, 3.4.3 and
// 4.0.1, compared field by field with the real servers; only the fields the app could read are there.
import {Buffer} from 'node:buffer';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {extname, join, normalize} from 'node:path';
import {albums, numberOf, partners, people, photos, recognition, SEARCHES, users, VIDEO_SECONDS} from './library.mjs';

const LATENCY_MS = 15;
const CONTENT_TYPES = {
	'.css': 'text/css',
	'.html': 'text/html',
	'.jpg': 'image/jpeg',
	'.js': 'application/javascript',
	'.json': 'application/json',
	'.png': 'image/png',
	'.ttf': 'font/ttf',
	'.webp': 'image/webp',
	'.woff2': 'font/woff2',
};
// What the README asks of the server's owner for the TVs that enforce CORS.
const CORS = {
	'Access-Control-Allow-Origin': '*',
	'Access-Control-Allow-Headers': 'Authorization, x-api-key, Content-Type',
	'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
// The permissions the README asks for an API key. Asking for more would lock out the keys already in use.
const KEY_PERMISSIONS = new Set(['user.read', 'asset.read', 'asset.view', 'album.read', 'person.read']);

const PUBLIC = null;
const VERSIONS = {2: {major: 2, minor: 7, patch: 5}, 3: {major: 3, minor: 4, patch: 3}, 4: {major: 4, minor: 0, patch: 1}};

const clip = await readFile(new URL('./clip.mp4', import.meta.url));

class HttpError extends Error {
	constructor(status, message) {
		super(message);
		this.status = status;
	}
}

const isImage = (photo) => !photo.isVideo;
const canSee = (user, album) => album.owner === user || album.sharedWith.includes(user);

function findAlbum(user, id) {
	const album = albums.find((candidate) => candidate.id === id);
	if (!album || !canSee(user, album)) throw new HttpError(400, 'Not found or no album.read access');
	return album;
}

function drawPicture(label, width, height, hue) {
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<rect width="100%" height="100%" fill="hsl(${hue}, 45%, 40%)"/><rect width="100%" height="12%" fill="hsl(${hue}, 45%, 65%)"/>
<text x="50%" y="60%" font-family="sans-serif" font-size="${Math.min(width, height) / 3}" fill="#fff" text-anchor="middle">${label}</text></svg>`;
}

function drawPhoto(photo, size) {
	const short = size === 'preview' ? 1440 : 250;
	const [width, height] = photo.ratio >= 1 ? [short * photo.ratio, short] : [short, short / photo.ratio];
	return drawPicture(photo.number, Math.round(width), Math.round(height), (photo.number * 47) % 360);
}

/** The API of one major version, for one signed-in user. Each route: method, path, permission a key needs, answer. */
function createRoutes(version) {
	const isV2 = version === 2;

	const durationOf = (photo) => {
		if (!photo.isVideo) return null;
		return isV2 ? `00:00:0${VIDEO_SECONDS}.000` : VIDEO_SECONDS * 1000;
	};
	const describePhoto = (photo, withExif) => ({
		id: photo.id,
		type: photo.isVideo ? 'VIDEO' : 'IMAGE',
		ownerId: photo.owner.id,
		fileCreatedAt: `${photo.takenAt}.000Z`,
		localDateTime: `${photo.takenAt}.000Z`,
		duration: durationOf(photo) ?? (isV2 ? '0:00:00.00000' : null),
		width: Math.round(photo.ratio * 1000),
		height: 1000,
		createdAt: `${photo.addedAt}.000Z`,
		isFavorite: photo.isFavorite,
		isArchived: photo.isArchived,
		visibility: photo.isArchived ? 'archive' : 'timeline',
		...(withExif && {exifInfo: {...photo.place, exifImageWidth: Math.round(photo.ratio * 1000), exifImageHeight: 1000}}),
	});
	// Asked for by its id, a photo comes with all there is to know. Every other one says nothing of its camera.
	const describeInFull = (photo) => {
		const described = describePhoto(photo, true);
		const {make = null, model = null, ...shot} = photo.number % 2 ? {} : {make: 'Fuji', model: 'X100', lensModel: null, fNumber: 5.6, exposureTime: '1/250', iso: 400, focalLength: 23};
		return {
			...described,
			originalFileName: `DSC${String(photo.number).padStart(5, '0')}.jpg`,
			people: people.filter((person) => person.photos.includes(photo)).map(({id, name, isHidden}) => ({id, name, isHidden, birthDate: null, thumbnailPath: 'face.jpeg', faces: []})),
			exifInfo: {...described.exifInfo, state: null, description: '', make, model, ...shot, orientation: '1', timeZone: 'UTC', fileSizeInByte: 4200000 + photo.number},
		};
	};
	const describeAlbum = (album) => {
		const guests = album.sharedWith.map((user) => ({user: {id: user.id, name: user.name, email: user.email}, role: 'viewer'}));
		return {
			id: album.id,
			albumName: album.name,
			description: '',
			albumThumbnailAssetId: album.photos[0]?.id ?? null,
			assetCount: album.photos.length,
			createdAt: '2025-12-31T10:00:00.000Z',
			...(album.photos.length > 0 && {startDate: `${album.photos[album.photos.length - 1].takenAt}.000Z`, endDate: `${album.photos[0].takenAt}.000Z`}),
			order: album.order ?? 'desc',
			shared: guests.length > 0,
			...(isV2 ? {ownerId: album.owner.id, assets: [], albumUsers: guests} : {albumUsers: [{user: {id: album.owner.id, name: album.owner.name}, role: 'owner'}, ...guests]}),
		};
	};
	// Unknown to v2, which goes on by date taken without a word.
	const isByDateAdded = (query) => !isV2 && query.get('orderBy') === 'createdAt';
	const bucketOf = (photo, query) => `${(isByDateAdded(query) ? photo.addedAt : photo.takenAt).slice(0, 7)}-01`;
	const timeline = ({user, query}) => {
		const album = query.get('albumId') && findAlbum(user, query.get('albumId'));
		const person = people.find(({id}) => id === query.get('personId'));
		const [visibility, isFavorite] = [query.get('visibility'), query.has('isFavorite')];
		const withPartners = query.get('withPartners') === 'true';
		if (withPartners && (visibility !== 'timeline' || isFavorite)) throw new HttpError(400, 'withPartners is only supported for non-archived, non-trashed, non-favorited assets');
		const found = (album?.photos ?? person?.photos ?? photos.filter(({owner}) => owner === user || (withPartners && owner === partners.get(user)))).filter(
			(photo) => (!visibility || photo.isArchived === (visibility === 'archive')) && (!isFavorite || photo.isFavorite)
		);
		if (isByDateAdded(query)) return found.sort((a, b) => b.addedAt.localeCompare(a.addedAt));
		return query.get('order') === 'asc' ? found.reverse() : found;
	};
	// From v3 on, a search that names no visibility also finds the archived photos.
	const searched = (found, {user, body}) => found.filter((photo) => [user, partners.get(user)].includes(photo.owner) && (!photo.isArchived || (!isV2 && !body.visibility)));
	const searchResults = (request, photosToSearch) => {
		const {city, country, personIds, takenAfter, takenBefore, type, page = 1, size = 250} = request.body;
		const isOfPeople = (photo) => personIds.every((id) => people.find((person) => person.id === id).photos.includes(photo));
		const found = searched(photosToSearch, request).filter(
			(photo) =>
				(city === undefined || photo.place?.city === city) &&
				(country === undefined || photo.place?.country === country) &&
				(!personIds || isOfPeople(photo)) &&
				(!takenAfter || `${photo.takenAt}.000Z` >= takenAfter) &&
				(!takenBefore || `${photo.takenAt}.000Z` <= takenBefore) &&
				(!type || photo.isVideo === (type === 'VIDEO'))
		);
		const items = found.slice((page - 1) * size, page * size);
		return {assets: {total: items.length, count: items.length, items: items.map((photo) => describePhoto(photo)), nextPage: found.length > page * size ? String(page + 1) : null}};
	};

	return [
		['GET', '/server/version', PUBLIC, () => VERSIONS[version]],
		// Only tells what the settings of the server say: a service that is down is still there.
		['GET', '/server/features', PUBLIC, () => ({smartSearch: recognition.state !== 'off', facialRecognition: true, search: true, trash: true})],
		['GET', '/users/me', 'user.read', ({user}) => ({id: user.id, name: user.name, email: user.email})],
		['GET', '/timeline/buckets', 'asset.read', (request) => {
			const counts = new Map();
			for (const photo of timeline(request)) {
				const month = bucketOf(photo, request.query);
				counts.set(month, (counts.get(month) ?? 0) + 1);
			}
			return [...counts].map(([timeBucket, count]) => ({timeBucket, count}));
		}],
		['GET', '/timeline/bucket', 'asset.read', (request) => {
			const month = timeline(request).filter((photo) => bucketOf(photo, request.query) === request.query.get('timeBucket'));
			return {
				id: month.map(({id}) => id),
				ownerId: month.map(({owner}) => owner.id),
				isImage: month.map(isImage),
				ratio: month.map(({ratio}) => ratio),
				duration: month.map(durationOf),
				// No time zone, on every version.
				fileCreatedAt: month.map(({takenAt}) => takenAt),
				localOffsetHours: month.map(() => 0),
				city: month.map(({place}) => place?.city ?? null),
				country: month.map(({place}) => place?.country ?? null),
				isFavorite: month.map((photo) => photo.isFavorite),
				...(!isV2 && {createdAt: month.map(({addedAt}) => addedAt)}),
				isTrashed: month.map(() => false),
				livePhotoVideoId: month.map(() => null),
				// Null while the server has not made the thumbnail yet.
				thumbhash: month.map(({isNew}) => (isNew ? null : '1QcSHQRnh493V4dIh4eXh1h4kJUI')),
			};
		}],
		['GET', '/assets/:id', 'asset.read', ({id}) => describeInFull(findPhoto(id))],
		['GET', '/albums', 'album.read', ({user, query}) => {
			const seen = albums.filter((album) => canSee(user, album));
			if (query.has('assetId')) return seen.filter((album) => album.photos.some(({id}) => id === query.get('assetId'))).map(describeAlbum);
			// v2 only lists one's own albums, or the shared ones when asked for them.
			if (!isV2) return seen.map(describeAlbum);
			return seen.filter((album) => (query.has('shared') ? album.sharedWith.length > 0 : album.owner === user)).map(describeAlbum);
		}],
		['GET', '/albums/:id', 'album.read', ({user, id}) => describeAlbum(findAlbum(user, id))],
		['GET', '/people', 'person.read', ({user, query}) => {
			const known = people.filter(({owner, isHidden}) => owner === user && !isHidden);
			const [page, size] = [Number(query.get('page') ?? 1), Number(query.get('size') ?? 500)];
			return {
				total: known.length + 1,
				hidden: 1,
				hasNextPage: known.length > page * size,
				people: known.slice((page - 1) * size, page * size).map(({id, name}) => ({id, name, isHidden: false, birthDate: null, thumbnailPath: 'face.jpeg'})),
			};
		}],
		['GET', '/people/:id/thumbnail', 'person.read', ({id}) => {
			const person = people.find((candidate) => candidate.id === id);
			return {type: 'image/svg+xml', content: drawPicture(person.name[0] ?? '?', 250, 250, numberOf(id) * 90)};
		}],
		['GET', '/search/cities', 'asset.read', ({user}) => {
			const byCity = new Map();
			for (const photo of photos) if (photo.owner === user && photo.place && !byCity.has(photo.place.city)) byCity.set(photo.place.city, photo);
			return [...byCity.values()].map((photo) => describePhoto(photo, true));
		}],
		['POST', '/search/metadata', 'asset.read', (request) => searchResults(request, photos.slice().sort((a, b) => b.takenAt.localeCompare(a.takenAt)))],
		['POST', '/search/smart', 'asset.read', (request) => {
			if (recognition.state === 'off') throw new HttpError(400, 'Smart search is not enabled');
			if (recognition.state === 'down') throw new HttpError(500, 'Internal server error');
			return searchResults(request, SEARCHES[request.body.query] ?? []);
		}],
		// Only draws among the photos of the user and of their partners, even in a shared album. Always in the same order here.
		['POST', '/search/random', 'asset.read', (request) => {
			const {albumIds, size, type} = request.body;
			const source = albumIds ? findAlbum(request.user, albumIds[0]).photos : photos;
			const drawn = searched(source, request).filter((photo) => type !== 'IMAGE' || isImage(photo));
			return drawn.slice().sort((a, b) => ((a.number * 7919) % 1009) - ((b.number * 7919) % 1009)).slice(0, size).map((photo) => describePhoto(photo));
		}],
		['GET', '/assets/:id/thumbnail', 'asset.view', ({id, query}) => {
			const photo = findPhoto(id);
			if (photo.isNew) throw new HttpError(404, 'Asset media not found');
			return {type: 'image/svg+xml', content: drawPhoto(photo, query.get('size')), isMedia: true};
		}],
		['GET', '/assets/:id/video/playback', 'asset.view', ({id}) => {
			if (!findPhoto(id).isVideo) throw new HttpError(404, 'Not found');
			return {type: 'video/mp4', content: clip, isMedia: true};
		}],
	].map(([method, path, permission, answer]) => ({method, pattern: new RegExp(`^/api${path.replace(':id', '([^/]+)')}$`), permission, answer}));
}

function findPhoto(id) {
	const photo = photos.find((candidate) => candidate.id === id);
	if (!photo) throw new HttpError(404, 'Not found');
	return photo;
}

function authenticate(headers, query) {
	const key = headers['x-api-key'] ?? query.get('apiKey');
	const session = headers.authorization?.replace('Bearer ', '') ?? query.get('sessionKey');
	if (!key && !session) throw new HttpError(401, 'Authentication required');
	const user = users.find((candidate) => (key ? candidate.key === key : candidate.session === session));
	if (!user) throw new HttpError(401, key ? 'Invalid API key' : 'Invalid user token');
	return {user, hasKey: !!key};
}

function signIn({email, password}) {
	const user = users.find((candidate) => candidate.email === email && candidate.password === password);
	if (!user) throw new HttpError(401, 'Incorrect email or password');
	return {accessToken: user.session, userId: user.id, userEmail: user.email, name: user.name, isAdmin: false};
}

async function readBody(request) {
	const chunks = [];
	for await (const chunk of request) chunks.push(chunk);
	const text = Buffer.concat(chunks).toString();
	return text ? JSON.parse(text) : {};
}

function createApi(version, problems, delays, outages, asked) {
	const routes = createRoutes(version);
	const latencyOf = (url) => LATENCY_MS + Math.max(0, ...[...delays].filter(([part]) => url.includes(part)).map(([, ms]) => ms));

	const answer = async (request, response) => {
		const {pathname, searchParams: query} = new URL(request.url, 'http://api');
		// v4 lets other sites embed photos and videos, but not faces.
		const policy = (isMedia) => (version >= 4 ? {'Cross-Origin-Resource-Policy': isMedia ? 'cross-origin' : 'same-origin'} : {});
		const sendJson = (status, value) => {
			response.writeHead(status, {'Content-Type': 'application/json', ...CORS, ...policy(false)});
			response.end(JSON.stringify(value));
		};
		if (request.method === 'OPTIONS') {
			response.writeHead(204, CORS);
			response.end();
			return;
		}
		asked.push(pathname);
		try {
			const body = await readBody(request);
			await new Promise((resolve) => setTimeout(resolve, latencyOf(request.url)));
			if ([...outages].some((part) => request.url.includes(part))) throw new HttpError(502, 'Bad Gateway');
			if (`${request.method} ${pathname}` === 'POST /api/auth/login') {
				sendJson(201, signIn(body));
				return;
			}
			const {user, hasKey} = authenticate(request.headers, query);
			const route = routes.find(({method, pattern}) => method === request.method && pattern.test(pathname));
			if (!route) {
				problems.push(`the fake server doesn't know ${request.method} ${pathname}: add it to e2e/server.mjs`);
				throw new HttpError(404, `Cannot ${request.method} ${pathname}`);
			}
			if (hasKey && route.permission !== PUBLIC && !KEY_PERMISSIONS.has(route.permission)) throw new HttpError(403, `Missing required permission: ${route.permission}`);
			const result = route.answer({user, query, body, id: route.pattern.exec(pathname)[1]});
			if (!result.content) {
				sendJson(200, result);
				return;
			}
			const content = Buffer.from(result.content);
			const headers = {'Content-Type': result.type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=86400', ...CORS, ...policy(result.isMedia)};
			const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? '');
			if (!range) {
				response.writeHead(200, headers);
				response.end(content);
				return;
			}
			const [first, last] = [Number(range[1]), range[2] ? Number(range[2]) : content.length - 1];
			response.writeHead(206, {...headers, 'Content-Range': `bytes ${first}-${last}/${content.length}`});
			response.end(content.subarray(first, last + 1));
		} catch (error) {
			if (!(error instanceof HttpError)) problems.push(`the fake server failed on ${request.method} ${pathname}: ${error.stack}`);
			const status = error.status ?? 500;
			sendJson(status, version === 2 ? {message: error.message, statusCode: status} : {message: error.message});
		}
	};
	return createServer((request, response) => void answer(request, response));
}

function createApp(dist) {
	return createServer((request, response) => {
		const {pathname} = new URL(request.url, 'http://app');
		const file = join(dist, normalize(decodeURIComponent(pathname)));
		readFile(file).then(
			(content) => {
				response.writeHead(200, {'Content-Type': CONTENT_TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store'});
				response.end(content);
			},
			() => {
				response.writeHead(404);
				response.end();
			}
		);
	});
}

const listen = (server, port) =>
	new Promise((resolve, reject) => {
		server.once('error', reject);
		server.listen(port, '127.0.0.1', resolve);
	});

/**
 * `problems` fills with what the app asked and the fake server couldn't answer. `delays`: the milliseconds
 * added to the answers whose address holds a text, such as 'timeBucket=2025-12-01'. `outages`: such texts too,
 * for the requests that fail. `asked`: the path of every request, in order.
 */
export async function startServer({dist, port, version}) {
	const problems = [];
	const delays = new Map();
	const outages = new Set();
	const asked = [];
	const servers = [createApp(dist), createApi(version, problems, delays, outages, asked)];
	await listen(servers[0], port);
	await listen(servers[1], port + 1);
	return {
		appUrl: `http://127.0.0.1:${port}/index.html`,
		apiUrl: `http://127.0.0.1:${port + 1}`,
		version,
		problems,
		delays,
		outages,
		asked,
		close: () => {
			for (const server of servers) {
				server.close();
				server.closeAllConnections();
			}
		},
	};
}
