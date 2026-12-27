// The journeys of a user with a remote. Each one starts the app anew, on a TV that remembers what `launch` gives.
import {albums, alice, ARCHIVED, bob, carol, changes, FAVORITES, JUST_ADDED, KYOTO, LISBON, OSLO, people, photos, SEARCHES} from './library.mjs';

const TIMELINE = photos.filter(({owner, isArchived}) => owner === alice && !isArchived);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const photoOf = (number) => photos.find((photo) => photo.number === number);
const isAlices = (number) => photoOf(number).owner === alice;
const isBobs = (number) => photoOf(number).owner === bob;
// "Dec 2025", as the date rail writes it.
const monthOf = (number) => {
	const [year, month] = photoOf(number).takenAt.split('-');
	return `${MONTHS[month - 1]} ${year}`;
};
const numbersIn = (cards) => cards.map(({photo}) => photo);
// Months arrive in any order: a key pressed before the first one goes to the photos that are there.
const expectPhoto = (tv, number) => tv.expect(`photo ${number} on screen`, async () => numbersIn(await tv.photos()).includes(number));
const fileName = (number) => `DSC${String(number).padStart(5, '0')}.jpg`;
const album = (name) => albums.find((candidate) => candidate.name === name).photos.map(({number}) => number);

// As versions before 1.7.3 stored them: these accounts must go on opening.
const keyAccount = (server, user, addedAt = 1) => ({id: `${user.name}-key`, baseUrl: server.apiUrl, method: 'API_KEY', apiKey: user.key, addedAt});
const passwordAccount = (server, user, addedAt = 1) => ({id: `${user.name}-password`, baseUrl: server.apiUrl, method: 'USER_CREDENTIALS', email: user.email, accessToken: user.session, addedAt});
const remember = (...accounts) => ({immich_accounts: {version: 2, accounts, defaultAccountId: null, lastActiveAccountId: accounts[0].id}});

// Both ignore a press that comes right after they show up: it was meant for the screen before.
const DOUBLE_PRESS_MS = 700;

/** Opens the app on Alice's photos, which gives the focus to the newest. */
async function openPhotos(tv, server, storage) {
	await tv.launch({...remember(keyAccount(server, alice)), ...storage});
	await tv.expectFocusOnPhoto(0);
}

const isInMenu = (focus) => !!focus && focus.box.right <= 220;

/** Opens a view from the menu, which gives it the focus. */
async function openView(tv, name) {
	await tv.choose(name);
	await tv.expect(`the focus in ${name}`, async () => {
		const focus = await tv.focus();
		return !!focus && !isInMenu(focus);
	});
}

/** Opens Settings on a category. The focus stays on it. */
async function openSettings(tv, category) {
	await openView(tv, 'Settings');
	await tv.goTo(category, 'vertically');
}

async function openAlbum(tv, name) {
	await openView(tv, 'Albums');
	await tv.choose(name);
	await tv.expectFocusOnPhoto(album(name)[0]);
}

async function openSignIn(tv, tab) {
	await tv.launch();
	await tv.wait(DOUBLE_PRESS_MS);
	await tv.choose('Add account');
	await tv.choose(tab, 'vertically');
}

const expectPhotosOf = (tv, isWanted, whose) =>
	tv.expect(`photos of ${whose} only`, async () => {
		const numbers = numbersIn(await tv.photos());
		return (numbers.length > 0 && numbers.every(isWanted)) || `photos ${numbers.join(', ')}`;
	});

const DESCRIBE = 'Describe a photo';
const matches = (words) => SEARCHES[words].filter(({isArchived}) => !isArchived).map(({number}) => number);
const [BEACH, FAMILY_MEALS] = [matches('beach'), matches('family meal')];
const NEWEST_BEACH = Math.min(...BEACH);
const VIDEOS = TIMELINE.filter(({isVideo}) => isVideo).map(({number}) => number);

async function expectBackToSearch(tv) {
	await tv.press('back');
	await tv.expectFocus(DESCRIBE);
}

/** Back asks to leave the app from here, once. */
async function expectBackToLeave(tv, where) {
	const before = await tv.exits();
	await tv.press('back');
	await tv.expect(`Back to leave the app from ${where}`, async () => (await tv.exits()) === before + 1);
}

export const journeys = {
	async 'sign in with an API key'(tv, server) {
		await openSignIn(tv, 'API Key');
		await tv.fill('Server URL', server.apiUrl);
		await tv.fill('API Key', 'wrong-key');
		await tv.choose('Connect');
		await tv.expectText('Invalid API key');
		await tv.choose('Clear API Key');
		await tv.fill('API Key', alice.key);
		await tv.choose('Connect');
		await tv.expectFocusOnPhoto(0);
		await expectPhotosOf(tv, isAlices, 'Alice');

		await tv.relaunch();
		await expectPhotosOf(tv, isAlices, 'Alice');
	},

	async 'sign in with an email'(tv, server) {
		await openSignIn(tv, 'Email');
		await tv.fill('Server URL', `${server.apiUrl}/`);
		await tv.fill('Email', bob.email);
		await tv.fill('Password', 'wrong');
		await tv.choose('Connect');
		await tv.expectText('Invalid email or password');
		await tv.choose('Clear Password');
		await tv.fill('Password', bob.password);
		await tv.choose('Connect');
		await expectPhotosOf(tv, isBobs, 'Bob');
	},

	async 'moving around the photos'(tv, server) {
		await openPhotos(tv, server);
		await tv.press('right');
		await tv.expectFocusOnPhoto(1);
		const {box} = await tv.settle();
		const isInColumn = (other) => other.box.left < box.right && box.left < other.box.right;
		await tv.press('down');
		await tv.expect('the focus on the photo below', async () => {
			const focus = await tv.settle();
			return focus.photo > 1 && focus.isVisible && isInColumn(focus);
		});
		await tv.press('up');
		await tv.expect('the focus on the photo above', async () => {
			const focus = await tv.settle();
			return focus.photo <= 2 && focus.isVisible && isInColumn(focus);
		});

		// Nothing on the left of the first photo of a row: the menu is next. The way back is the same.
		await tv.press('down');
		const row = [];
		for (let focus = await tv.settle(); focus.photo !== null && row.length < 10; focus = await tv.settle()) {
			row.push(focus.photo);
			await tv.press('left');
		}
		await tv.goTo('Albums');
		await tv.press('right');
		await tv.expectFocusOnPhoto(row[row.length - 1]);
	},

	async 'long scroll'(tv, server) {
		await openPhotos(tv, server);
		await tv.hold('down', 4000);
		const {photo} = await tv.settle();
		if (!(photo > 60)) throw new Error(`the focus only went to photo ${photo}`);
		await tv.expectFocusOnPhoto(photo);
		await tv.expect('every photo on screen to load', async () => {
			const missing = (await tv.photos()).filter(({hasPicture}) => !hasPicture);
			return missing.length === 0 || `no picture for ${numbersIn(missing).join(', ')}`;
		});
		await tv.hold('up', 6000);
		await tv.expect('the focus on the first row', async () => (await tv.settle()).photo < 6);
	},

	async 'jump along the date rail'(tv, server) {
		await openPhotos(tv, server);
		for (let i = 0; i < 10 && (await tv.settle()).role !== 'scrollbar'; i++) await tv.press('right');
		await tv.expect('the date rail on the month on screen', async () => (await tv.focus()).value === monthOf(0));
		await tv.press('down', 24);
		await tv.expect('the date rail two years earlier', async () => (await tv.focus()).value === 'Dec 2023' || (await tv.focus()).value);
		await tv.press('ok');
		await tv.expect('the focus on a photo of that month', async () => {
			const {photo} = await tv.settle();
			return (photo !== null && monthOf(photo) === 'Dec 2023') || `photo ${photo}`;
		});
		await tv.hold('up', 1500);
		await tv.expect('photos of the next year above', async () => photoOf((await tv.settle()).photo).takenAt > '2024');
	},

	async 'date rail of an album'(tv, server) {
		await openPhotos(tv, server);
		await openAlbum(tv, 'Harbour');
		// The rail of the photos is still there, behind.
		for (let i = 0; i < 10 && (await tv.settle()).role !== 'scrollbar'; i++) await tv.press('right');
		await tv.expect('the date rail on the month on screen', async () => (await tv.focus()).value === 'Mar 2025' || (await tv.focus()).label);
		await tv.press('down');
		await tv.expect('the date rail a month earlier', async () => (await tv.focus()).value === 'Feb 2025' || (await tv.focus()).value);
		await tv.press('ok');
		await tv.expect('the focus on a photo of that month', async () => {
			const {photo} = await tv.settle();
			return (photo !== null && monthOf(photo) === 'Feb 2025') || `photo ${photo}`;
		});
		await tv.press('back');
		await tv.expectFocus('Harbour');
	},

	async 'photo on the whole screen'(tv, server) {
		await openPhotos(tv, server);
		await tv.press('right right right ok');
		await tv.expectPicture(3);
		await tv.expectText(`4 / ${TIMELINE.length}`);
		await tv.press('right');
		await tv.expectPicture(4);
		// The archived photo stays out of the timeline.
		await tv.press('right');
		await tv.expectPicture(ARCHIVED + 1);
		await tv.press('left left');
		await tv.expectPicture(3);

		// The bar fades out after a few seconds: Down brings it back, or goes to its first button.
		await tv.press('down');
		await tv.chooseIcon('Rotate');
		await tv.expect('the photo on its side', async () => (await tv.picture())?.turn === 90);
		await tv.press('back');
		await tv.expectFocusOnPhoto(3);
		await tv.press('ok');
		await tv.expect('the photo still on its side', async () => (await tv.picture())?.turn === 90);

		// The focus follows the photo seen last, months away from the first, and past a video.
		const last = 47;
		await tv.press('right', TIMELINE.findIndex(({number}) => number === last) - 3);
		await tv.expectPicture(last);
		await tv.press('back');
		await tv.expectFocusOnPhoto(last);
		await tv.press('back');
		await tv.expect('one Back too many to leave the app', async () => (await tv.exits()) === 1);
	},

	async 'infos about a photo'(tv, server) {
		await openPhotos(tv, server);
		await tv.press('right right right right ok');
		await tv.expectPicture(4);
		await tv.press('down');
		await tv.chooseIcon('Info');
		for (const text of ['Press Back to close', 'Lisbon', 'Portugal', 'Fuji X100', 'DSC00004.jpg', 'Zoe', 'Garden']) await tv.expectText(text);
		// What is not known has no line; the panel follows the photo.
		await tv.press('right');
		await tv.expectPicture(ARCHIVED + 1);
		await tv.press('right');
		await tv.expectPicture(ARCHIVED + 2);
		await tv.expectText('DSC00007.jpg');
		await tv.expectNoText('Fuji X100');
		// Nothing is asked about the photos gone past.
		const detailsAsked = () => server.asked.filter((path) => /\/assets\/[^/]+$/.test(path)).length;
		const before = detailsAsked();
		await tv.hold('right', 1500);
		const {photo} = await tv.picture();
		await tv.expectText(fileName(photo));
		if (!(photo > ARCHIVED + 8) || detailsAsked() - before > 2) throw new Error(`${detailsAsked() - before} photos asked about up to photo ${photo}`);
		await tv.press('back');
		await tv.expectNoText('Press Back to close');
		await tv.expectPicture(photo);
		await tv.press('back');
		await tv.expectFocusOnPhoto(photo);
	},

	async 'infos from the other pages'(tv, server) {
		const [, max] = people;
		await openPhotos(tv, server);
		// Back closes the panel, then the photo.
		const readInfos = async (number) => {
			await tv.expectFocusOnPhoto(number);
			await tv.press('ok');
			if (photoOf(number).isVideo) {
				await tv.expect('the video to play', async () => (await tv.video())?.time > 0);
				await tv.press('down');
				await tv.expectFocus('Pause');
				await tv.press('down');
			} else {
				await tv.expectPicture(number);
				await tv.press('down');
				await tv.chooseIcon('Info');
			}
			await tv.expectText('Press Back to close');
			await tv.expectText(fileName(number));
			await tv.press('back');
			await tv.expectNoText('Press Back to close');
			await tv.press('back');
			await tv.expectFocusOnPhoto(number);
		};
		await openView(tv, 'Explore');
		const inLisbon = photos.find(({place, isArchived}) => place === LISBON && !isArchived);
		for (const [tile, number] of [[max.name, max.photos[0].number], ['Lisbon', inLisbon.number], ['Videos', VIDEOS[0]], ['Archive', ARCHIVED]]) {
			await tv.choose(tile);
			await readInfos(number);
			await tv.press('back');
			await tv.expectFocus(tile);
		}
		await openView(tv, 'Favorites');
		await tv.press('down');
		await readInfos((await tv.settle()).photo);
		await openView(tv, 'Search');
		await tv.typeIn(DESCRIBE, 'beach');
		await readInfos(BEACH[0]);
		await expectBackToSearch(tv);
	},

	async 'photo that is late, or that fails'(tv, server) {
		const preview = (number) => `${photoOf(number).id}/thumbnail?size=preview`;
		await openPhotos(tv, server);
		server.delays.set(preview(2), 3000);
		await tv.press('ok');
		await tv.expectPicture(0);
		await tv.press('right right');
		await tv.expectText('Loading');
		await tv.expectNoText('Loading');
		await tv.expectPicture(2);
		await tv.expectText(`3 / ${TIMELINE.length}`);

		server.outages.add(preview(4));
		await tv.press('right right');
		await tv.expectText('This photo can’t be displayed');
		await tv.expectFocus('Try again');
		// It still can't be, then it can.
		await tv.press('down ok');
		await tv.expectFocus('Try again');
		server.outages.clear();
		await tv.press('ok');
		await tv.expectPicture(4);
		await tv.expectNoText('This photo can’t be displayed');
		await tv.press('left');
		await tv.expectPicture(3);
		await tv.press('back');
		await tv.expectFocusOnPhoto(3);
	},

	async 'video'(tv, server) {
		const [, video, after] = album('Concert');
		await openPhotos(tv, server);
		await openAlbum(tv, 'Concert');
		await tv.goTo('0:08');
		await tv.expectFocusOnPhoto(video);
		await tv.press('ok');
		await tv.expect('the video to play', async () => {
			const seen = await tv.video();
			return !!seen && seen.photo === video && seen.width > 0 && !seen.isPaused && seen.time > 0.3;
		});
		// Pause acts at once, and opens the bar.
		await tv.press('pause');
		await tv.expect('the video to pause', async () => (await tv.video()).isPaused);
		await tv.expectFocus('Play');
		await tv.press('play');
		await tv.expect('the video to go on', async () => !(await tv.video()).isPaused);
		await tv.press('ok');
		await tv.expect('the video to pause again', async () => (await tv.video()).isPaused);
		await tv.press('rewind');
		await tv.expect('the video at its start', async () => (await tv.video()).time === 0 || (await tv.video()).time);
		await tv.press('ok');
		await tv.expect('the video to go on again', async () => !(await tv.video()).isPaused);
		// From the time to the buttons, and from there to what is known of it.
		await tv.press('left');
		await tv.expectFocus('Go back 10 seconds');
		await tv.press('up down down');
		await tv.expectText('Press Back to close');
		await tv.expectText(fileName(video));
		await tv.expectNoText('00:08');
		await tv.expect('"Info" to have gone with the bar', async () => (await tv.texts()).filter((text) => text === 'Info').length === 1);
		await tv.press('back');
		await tv.expectNoText('Press Back to close');
		// The first Back closes the bar.
		await tv.press('ok');
		await tv.expectFocus('Pause');
		await tv.expectText('Info');
		await tv.press('back');
		for (const text of ['2 / 3', '00:08', 'Info']) await tv.expectNoText(text);
		await tv.press('right');
		await tv.expectPicture(after);
		await tv.press('left');
		await tv.expect('the video again', async () => (await tv.video())?.time > 0);
		await tv.press('back');
		await tv.expectFocusOnPhoto(video);
	},

	async 'video that is late, or that fails'(tv, server) {
		// Not played by another journey: the browser would have them already.
		const [late, failing] = VIDEOS.slice(1);
		const playback = (number) => `${photoOf(number).id}/video/playback`;
		const expectToPlay = (number) =>
			tv.expect(`video ${number} to play`, async () => {
				const seen = await tv.video();
				return !!seen && seen.photo === number && !seen.isPaused && seen.time > 0;
			});
		await openPhotos(tv, server);
		await openView(tv, 'Explore');
		await tv.choose('Videos');
		await tv.expectFocusOnPhoto(VIDEOS[0]);
		await tv.press('down');
		await tv.expectFocusOnPhoto(late);
		server.delays.set(playback(late), 1500);
		await tv.press('ok pause');
		await tv.wait(3000);
		await tv.expect('the video to wait', async () => {
			const {isPaused, time, width} = await tv.video();
			return isPaused && time === 0 && width > 0;
		});
		await tv.press('play');
		await expectToPlay(late);
		// The bar that Pause opened, then the video.
		await tv.press('back back');
		await tv.expectFocusOnPhoto(late);

		// Its bar is open as it fails: it is closed once it plays.
		server.delays.set(playback(failing), 1500);
		server.outages.add(playback(failing));
		await tv.press('down');
		await tv.expectFocusOnPhoto(failing);
		await tv.press('ok ok');
		await tv.expectText('This video can’t be played');
		await tv.expectFocus('Try again');
		server.outages.clear();
		await tv.press('ok');
		await expectToPlay(failing);
		await tv.press('back');
		await tv.expectFocusOnPhoto(failing);

		await tv.press('ok');
		await expectToPlay(failing);
		await tv.hold('down', 600);
		await tv.expectFocus('Pause');
		await tv.expectNoText('Press Back to close');
		await tv.press('back back');
		await tv.expectFocusOnPhoto(failing);
	},

	async 'slideshow'(tv, server) {
		const [first, second, third] = album('Lighthouse');
		await openPhotos(tv, server, {immich_slideshow: {intervalSeconds: 5, order: 'sequential'}});
		await openAlbum(tv, 'Lighthouse');
		await tv.choose('Slideshow', 'vertically');
		await tv.expectPicture(first);
		await tv.expect('the next photo by itself', async () => (await tv.picture())?.photo === second, 8000);
		// The controls have faded out: OK brings them back, on Pause.
		await tv.press('ok');
		await tv.chooseIcon('Pause');
		await tv.wait(6000);
		await tv.expectPicture(second);
		// They have faded out again: the arrows turn the pages.
		await tv.press('right');
		await tv.expectPicture(third);
		await tv.press('back');
		await tv.expectFocusOnPhoto(first);

		// From a photo, and back to it.
		await tv.press('right ok');
		await tv.expectPicture(second);
		await tv.press('down');
		await tv.chooseIcon('Slideshow');
		await tv.expectText('Pause');
		await tv.expectPicture(second);
		// Held, Back closes the slideshow and nothing more.
		await tv.hold('back', 600);
		await tv.expectNoText('Pause');
		await tv.expectPicture(second);
		await tv.press('back');
		await tv.expectFocusOnPhoto(second);
	},

	async 'slideshow of a person'(tv, server) {
		const [zoe] = people;
		await openPhotos(tv, server, {immich_slideshow: {intervalSeconds: 5, order: 'shuffle'}});
		await openView(tv, 'Search');
		await tv.choose(zoe.name);
		const first = zoe.photos[0].number;
		await tv.expectFocusOnPhoto(first);
		await tv.press('ok');
		await tv.expectPicture(first);
		await tv.press('down');
		await tv.chooseIcon('Slideshow');
		await tv.expectText('Pause');
		// From any month: Back goes to where that photo is.
		await tv.expect('a photo of her from another month by itself', async () => {
			const shown = await tv.picture();
			return zoe.photos.some(({number}) => number === shown?.photo && monthOf(number) !== monthOf(first));
		}, 15000);
		const {photo} = await tv.picture();
		if (server.asked.includes('/api/search/random')) throw new Error('drawn by the server, which leaves out her photos in shared albums');
		await tv.press('back');
		await tv.expectNoText('Pause');
		await tv.expectPicture(photo);
		await tv.press('back');
		await tv.expectFocusOnPhoto(photo);
		await tv.press('back');
		await tv.expectFocus(zoe.name);
	},

	async 'albums'(tv, server) {
		await openPhotos(tv, server);
		await openView(tv, 'Albums');
		await tv.expectText(`${albums.length} albums`);
		for (const {name} of albums) await tv.expectText(name);

		await tv.choose('Garden');
		await tv.expectFocusOnPhoto(album('Garden')[0]);
		await tv.expectText('9 items');
		// An archived photo still belongs to its albums.
		await expectPhoto(tv, ARCHIVED);
		await tv.press('back');
		await tv.expectFocus('Garden');

		// The arrow above the photos does the same as Back.
		await tv.choose('Family reunion');
		await tv.expectFocusOnPhoto(album('Family reunion')[0]);
		await tv.goTo('Slideshow', 'vertically');
		await tv.press('left ok');
		await tv.expectFocus('Family reunion');

		await tv.typeIn('Find an album', 'harb');
		await tv.expectText(`1 of ${albums.length} albums`);
		await tv.expectNoText('Garden');
		await tv.press('back');
		await tv.expectText('Garden');
		await tv.expectText('Find an album');
		await expectBackToLeave(tv, 'the albums');
	},

	async 'places'(tv, server) {
		await openPhotos(tv, server);
		await openView(tv, 'Explore');
		await tv.choose('3 places');
		await tv.expectFocus('Kyoto');
		for (const {city, country} of [KYOTO, LISBON, OSLO]) {
			await tv.expectText(city);
			await tv.expectText(country);
		}
		await tv.choose('Lisbon');
		const taken = photos.filter(({place, isArchived}) => place === LISBON && !isArchived);
		await tv.expectFocusOnPhoto(taken[0].number);
		await tv.expectText(`${taken.length} items`);
		await tv.press('ok');
		await tv.expectText('Lisbon, Portugal');
		await tv.press('back back');
		await tv.expectFocus('Lisbon');
		await tv.press('back');
		await tv.expectFocus('3 places');

		// The latest places are there without the list.
		await tv.choose('Lisbon');
		await tv.expectFocusOnPhoto(taken[0].number);
		await tv.press('back');
		await tv.expectFocus('Lisbon');
		await expectBackToLeave(tv, 'Explore');
	},

	async 'explore'(tv, server) {
		const [zoe, max, stranger] = people;
		await openPhotos(tv, server);
		await openView(tv, 'Explore');
		await tv.expectFocus(zoe.name);
		for (const {name} of [zoe, max]) await tv.expect(`the face of ${name}`, async () => !!(await tv.control(name))?.hasPicture);
		await tv.expectNoText(stranger.name);
		// The remote reaches each tile, and the page doesn't scroll.
		const library = ['Videos', ...(server.version === 2 ? [] : ['Recently added']), 'Archive'];
		for (const name of [max.name, 'See all', 'Lisbon', 'Oslo', '3 places', ...library]) await tv.goTo(name);
		if (server.version === 2) await tv.expectNoText('Recently added');
		await tv.expectText('Explore');

		// From a photo back to Explore, through everyone and a person.
		await tv.choose('See all');
		await tv.expectFocus(zoe.name);
		await tv.expectText('No name');
		await tv.press('right ok');
		await tv.expectText(`${max.photos.length} items, 2023 to 2025`);
		await tv.expectFocusOnPhoto(max.photos[0].number);
		await tv.press('right ok');
		await tv.expectPicture(max.photos[1].number);
		await tv.press('back');
		await tv.expectFocusOnPhoto(max.photos[1].number);
		await tv.press('back');
		await tv.expectFocus(max.name);
		await tv.press('back');
		await tv.expectFocus('See all');
		await expectBackToLeave(tv, 'Explore');
	},

	async 'an arrow pressed while a page loads'(tv, server) {
		const [, max] = people;
		await openPhotos(tv, server);
		await openView(tv, 'Explore');
		await tv.expectFocus(people[0].name);
		// Nothing has the focus yet: the arrow has only one place to go, and the photos take it from there.
		server.delays.set('/timeline/', 1200);
		await tv.choose(max.name);
		await tv.press('down');
		await tv.expectFocus('Back');
		await tv.expectFocusOnPhoto(max.photos[0].number);
		await tv.press('back');
		await tv.expectFocus(max.name);

		await openView(tv, 'Albums');
		await tv.choose('Garden');
		await tv.press('right');
		await tv.expectFocusOnPhoto(album('Garden')[0]);
	},

	async 'someone hidden while in focus'(tv, server) {
		await openPhotos(tv, server);
		await openView(tv, 'Explore');
		await tv.expectFocus('Zoe');
		await tv.press('right');
		await tv.expectFocus('Max');
		changes.hide('Max');
		await tv.leaveAndComeBack();
		await tv.expectNoText('Max');
		await tv.expectFocus('See all');

		await tv.press('ok');
		await tv.expectFocus('Zoe');
		changes.hide('Zoe');
		await tv.leaveAndComeBack();
		await tv.expectNoText('Zoe');
		await tv.expect('the focus on who is left', async () => (await tv.focus())?.hasPicture);
	},

	async 'explore while the server is down'(tv, server) {
		await openPhotos(tv, server);
		server.outages.add('/people').add('/search/cities');
		await openView(tv, 'Explore');
		await tv.expect('the focus on Try again', async () => (await tv.focus())?.label === 'Try again', 10000);
		await tv.expectText('Library');
		await tv.expectNoText('People');
		server.outages.clear();
		await tv.press('ok');
		await tv.expectFocus(people[0].name);
		await tv.expectText('Lisbon');
	},

	async 'hundreds of people'(tv, server) {
		await tv.launch(remember(keyAccount(server, carol)));
		await openView(tv, 'Explore');
		await tv.expect('the face of Guest 8', async () => !!(await tv.control('Guest 8'))?.hasPicture);
		// Whichever way the server wants to be asked for faces, the app knows by now.
		server.asked.length = 0;
		await tv.choose('See all');
		await tv.expectFocus('Guest 1');
		await tv.press('down right');
		await tv.expectFocus('Guest 11');
		// The last row with a name has two people.
		await tv.press('right right down');
		await tv.expectFocus('Guest 20');

		await tv.hold('down', 9000);
		const last = await tv.settle();
		await tv.expect('the last row, whose faces have loaded', async () => {
			const focus = await tv.focus();
			return focus.isVisible && focus.hasPicture && focus.box.bottom > 900;
		});
		const faces = server.asked.filter((path) => path.startsWith('/api/people/'));
		const twice = faces.filter((path, index) => faces.indexOf(path) !== index);
		if (twice.length) throw new Error(`${twice.length} faces asked for twice, out of ${new Set(faces).size}`);
		await tv.press('down');
		if ((await tv.settle()).box.top !== last.box.top) throw new Error('there was still a row below');
		await tv.press('ok');
		await tv.expect('the photos of one person', async () => (await tv.photos()).length > 0);
		await tv.expectText('No name');
		await tv.press('back');
		await tv.expect('the focus on the same face', async () => {
			const {box} = await tv.settle();
			return (box.top === last.box.top && box.left === last.box.left) || JSON.stringify(box);
		});

		await tv.hold('up', 9000);
		await tv.press('up');
		await tv.expectFocus('Back');
		await tv.press('down left');
		await tv.expect('the focus in the menu', async () => isInMenu(await tv.settle()));
	},

	async 'hundreds of people, the rest of whom does not come'(tv, server) {
		await tv.launch(remember(keyAccount(server, carol)));
		await openView(tv, 'Explore');
		await tv.expectFocus('Guest 1');
		server.outages.add('/people?page=2');
		server.asked.length = 0;
		await tv.choose('See all');
		await tv.press('down');
		await tv.expectFocus('Guest 10');
		await tv.expect('three tries, of two pages each', async () => server.asked.filter((path) => path === '/api/people').length === 6, 10000);
		await tv.expectFocus('Guest 10');
		await tv.hold('down', 9000);
		await tv.expectFocus('Try again');
		if (!(await tv.focus()).isVisible) throw new Error('Try again is not on the screen');

		// Back to the one who had the focus, with the others under it.
		server.outages.clear();
		await tv.press('ok');
		const {box} = await tv.settle();
		await tv.press('down down');
		await tv.expect('the focus on someone further down', async () => {
			const focus = await tv.focus();
			return focus.hasPicture && (focus.box.top !== box.top || JSON.stringify(focus));
		});
		if (await tv.control('Try again')) throw new Error('Try again is still there');
	},

	async 'favorites'(tv, server) {
		await openPhotos(tv, server, {immich_slideshow: {intervalSeconds: 5, order: 'shuffle'}});
		await openView(tv, 'Favorites');
		const [first] = FAVORITES;
		await tv.expectFocusOnPhoto(first);
		await tv.expectText(`${FAVORITES.length} items`);
		await expectPhotosOf(tv, (number) => FAVORITES.includes(number), 'the favorites');
		// No arrow in a view of the menu.
		if (await tv.control('Back')) throw new Error('there is an arrow to go back');
		await tv.press('up');
		await tv.expectFocus('Slideshow');
		await tv.press('ok');
		await tv.expect('a favorite', async () => FAVORITES.includes((await tv.picture())?.photo));
		const {photo} = await tv.picture();
		await tv.expect('another one by itself', async () => {
			const shown = (await tv.picture())?.photo;
			return shown !== photo && FAVORITES.includes(shown);
		}, 8000);
		await tv.press('back');
		await tv.press('ok');
		await tv.expect('a favorite on the whole screen', async () => FAVORITES.includes((await tv.picture())?.photo));
		await tv.press('back');

		// None left while they are on screen: the menu gets the focus, nothing else can have it.
		changes.remove(...FAVORITES);
		await tv.leaveAndComeBack();
		await tv.expectText('No favorites yet');
		await tv.expectFocus('Favorites');
		await expectBackToLeave(tv, 'the favorites');
	},

	async 'videos, recently added and archive'(tv, server) {
		await openPhotos(tv, server);
		await openView(tv, 'Explore');
		await tv.choose('Videos');
		const videos = photos.filter(({owner, isVideo}) => owner === alice && isVideo).map(({number}) => number);
		await tv.expectFocusOnPhoto(videos[0]);
		await tv.expectText(`${videos.length} items`);
		await expectPhotosOf(tv, (number) => videos.includes(number), 'the videos');
		await tv.expectNoText('Slideshow');
		await tv.press('back');
		await tv.expectFocus('Videos');

		if (server.version > 2) {
			await tv.choose('Recently added');
			await tv.expectFocusOnPhoto(JUST_ADDED);
			await tv.expectText('Tue, Dec 30, 2025');
			await tv.press('ok right');
			await tv.expectPicture(0);
			await tv.press('back');
			await tv.expectFocusOnPhoto(0);
			await tv.press('back');
			await tv.expectFocus('Recently added');
		}

		await tv.choose('Archive');
		await tv.expectFocusOnPhoto(ARCHIVED);
		await tv.expectText('1 item');
		await tv.press('back');
		await tv.expectFocus('Archive');
	},

	async 'text search'(tv, server) {
		await openPhotos(tv, server);
		await openView(tv, 'Search');
		await tv.expectFocus(DESCRIBE);
		await tv.press('left');
		await tv.expect('the focus in the menu', async () => isInMenu(await tv.settle()));
		await tv.press('right');
		await tv.expectFocus(DESCRIBE);
		await tv.typeIn(DESCRIBE, 'nothing like it');
		await tv.expectText('No results found.');
		await tv.expectFocus('nothing like it');
		await tv.press('back');
		await tv.expectFocus(DESCRIBE);

		// The best match first, whatever its date.
		await tv.typeIn(DESCRIBE, 'beach');
		const [first, second] = BEACH;
		await tv.expectFocusOnPhoto(first);
		await tv.expectText(`${BEACH.length} results`);
		await expectPhotosOf(tv, (number) => BEACH.includes(number), 'the beach');
		await tv.press('ok');
		await tv.expectPicture(first);
		await tv.press('right');
		await tv.expectPicture(second);
		await tv.press('back');
		await tv.expectFocusOnPhoto(second);

		await tv.choose('Date', 'vertically');
		await expectPhoto(tv, NEWEST_BEACH);
		await tv.expectFocus('Date');
		await tv.goTo('Slideshow');
		// The first row does not reach across the page.
		await tv.press('down');
		await tv.expectFocusOnPhoto(NEWEST_BEACH);

		// The keyboard closes first, then the search.
		await tv.goTo('beach', 'vertically');
		await tv.press('ok');
		await tv.expect('a text input', async () => (await tv.focus())?.role === 'input');
		await tv.press('back');
		await tv.expectFocus('beach');
		await expectPhoto(tv, NEWEST_BEACH);
		await tv.press('back');
		await tv.expectFocus(DESCRIBE);
		await tv.expect('no photo', async () => (await tv.photos()).length === 0);
		await expectBackToLeave(tv, 'the search');
	},

	async 'search filters'(tv, server) {
		const [zoe, max] = people;
		// The name that older and newer versions of Immich give to one country.
		const [ANKARA, IZMIR] = [{city: 'Ankara', country: 'Türkiye'}, {city: 'Izmir', country: 'Turkey'}];
		changes.place(ANKARA, 200, 201, 203);
		changes.place(IZMIR, 210, 211);
		const found = (isWanted) => TIMELINE.filter(isWanted).map(({number}) => number);
		const isIn = (...places) => ({place}) => places.includes(place);
		await openPhotos(tv, server);
		await openView(tv, 'Search');

		await tv.choose('Place');
		await tv.expectFocus('All places');
		await tv.expectText('Turkey');
		await tv.expectNoText('Türkiye');
		await tv.press('back');
		await tv.expectFocus('Place');
		await tv.press('ok');
		await tv.goTo('Turkey', 'vertically');
		await tv.expectText('Whole country');
		await tv.press('ok');
		const turkey = found(isIn(ANKARA, IZMIR));
		await tv.expectFocusOnPhoto(turkey[0]);
		await tv.expectText(`${turkey.length} results`);

		// One city. It opens on the choice made so far.
		await tv.choose('Turkey', 'vertically');
		await tv.expectFocus('Whole country');
		await tv.choose('Izmir', 'vertically');
		await tv.expectText('2 results');
		await tv.choose('Izmir', 'vertically');
		await tv.expectFocus('Izmir');
		await tv.press('left');
		await tv.expectFocus('Turkey');
		await tv.choose('Portugal', 'vertically');
		const lisbon = found(isIn(LISBON));
		await tv.expectText(`${lisbon.length} results`);

		// With someone, then in a month without any photo of that place: the way out has the focus.
		await tv.choose('Person');
		await tv.expectFocus('Everyone');
		await tv.choose(zoe.name);
		const both = lisbon.filter((number) => zoe.photos.some((photo) => photo.number === number));
		await tv.expectFocusOnPhoto(both[0]);
		await tv.expectText(`${both.length} results`);
		await tv.choose('Date', 'vertically');
		await tv.choose('2023', 'vertically');
		await tv.expectText('No results found.');
		await tv.expectFocus('Remove “2023”');
		await tv.press('ok');
		await tv.expectText(`${both.length} results`);
		await tv.expectFocusOnPhoto(both[0]);

		// The months are those of the place where the photo was taken.
		await tv.choose(`Place ${LISBON.country}`, 'vertically');
		await tv.press('left');
		await tv.choose('All places', 'vertically');
		await tv.expectText(`${zoe.photos.length} results`);
		await tv.choose('Date', 'vertically');
		await tv.goTo('2024', 'vertically');
		await tv.press('right');
		await tv.expectFocus('Whole year');
		await tv.choose('Mar 2024', 'vertically');
		const march = zoe.photos.filter(({takenAt}) => takenAt.startsWith('2024-03'));
		await tv.expectText(`${march.length} results`);
		await tv.expectFocusOnPhoto(march[0].number);

		// Back undoes the whole search.
		await tv.press('back');
		await tv.expectFocus(DESCRIBE);
		await tv.expectText('Place');
		await tv.expectNoText('Mar 2024');

		// A filter on top of a description.
		await tv.typeIn(DESCRIBE, 'beach');
		await tv.expectFocusOnPhoto(BEACH[0]);
		await tv.choose('Type', 'vertically');
		await tv.choose('Videos', 'vertically');
		const films = BEACH.filter((number) => photoOf(number).isVideo);
		if (!films.length) await tv.expectText('No results found.');
		else await tv.expectFocusOnPhoto(films[0]);
		await expectBackToSearch(tv);
		if (max.photos.length === zoe.photos.length) throw new Error('the journey proves nothing');
	},

	async 'search after hundreds of people'(tv, server) {
		await tv.launch(remember(keyAccount(server, carol)));
		await openView(tv, 'Search');
		await tv.choose('Person');
		await tv.expectFocus('Everyone');
		// Five to a row, with those who have no name left out.
		await tv.press('right');
		await tv.expectFocus('Guest 1');
		await tv.press('down');
		await tv.expectFocus('Guest 6');
		await tv.hold('down', 1500);
		await tv.expectFocus('Guest 20');
		await tv.expect('its face', async () => (await tv.focus()).hasPicture);
		await tv.press('ok');
		await tv.expect('the photos of one person', async () => (await tv.focus()).photo !== null);
		await tv.choose('Guest 20', 'vertically');
		await tv.expectFocus('Guest 20');
		await tv.press('back');
	},

	async 'a filter with more people than the server gives at once'(tv, server) {
		changes.nameEveryone(carol);
		await tv.launch(remember(keyAccount(server, carol)));
		await openView(tv, 'Search');
		server.outages.add('/people?page=2');
		server.asked.length = 0;
		await tv.choose('Person');
		await tv.press('right');
		await tv.expectFocus('Guest 1');
		await tv.expect('Try again under the faces', async () => (await tv.texts()).includes('Try again'), 10000);
		await tv.expectFocus('Guest 1');
		await tv.hold('down', 9000);
		await tv.expectFocus('Try again');
		if (!(await tv.focus()).isVisible) throw new Error('Try again is not on the screen');

		// Back to the one who had the focus, with the others under it.
		server.outages.clear();
		await tv.press('ok');
		await tv.expectFocus('Guest 500');
		await tv.press('down');
		await tv.expectFocus('Guest 505');
		await tv.expectNoText('Try again');
		await tv.press('ok');
		await tv.expect('the photos of one person', async () => (await tv.focus()).photo !== null);
	},

	async 'search without a description'(tv, server) {
		// The service stops while the app is open: only a search can tell.
		await openPhotos(tv, server);
		await openView(tv, 'Search');
		changes.setRecognition('down');
		await tv.typeIn(DESCRIBE, 'beach');
		const isDown = 'The server’s image recognition isn’t answering. The filters work without a description.';
		await tv.expectText(isDown);
		await tv.expectFocus('Try again');
		server.delays.set('/search/smart', 1500);
		await tv.press('ok');
		await tv.expectText('Searching…');
		await tv.expectFocus('beach');
		await tv.expectFocus('Try again');
		changes.setRecognition('on');
		await tv.press('ok');
		await tv.expectText('Searching…');
		await tv.expectFocusOnPhoto(BEACH[0]);
		server.delays.clear();
		await tv.press('back');

		// Turned off by its owner.
		changes.setRecognition('off');
		await tv.relaunch();
		await tv.expectFocusOnPhoto(0);
		await tv.choose('Search');
		await tv.expectText('Searching by description is turned off on this server. The filters work without it.');
		await tv.expectNoText('Search ideas');
		await tv.expectFocus('Person');
		await tv.choose('Type');
		await tv.choose('Videos', 'vertically');
		await tv.expectFocusOnPhoto(VIDEOS[0]);
		await tv.expectText(`${VIDEOS.length} results`);
		await tv.press('back');
		await tv.expectFocus('Person');
		await expectBackToLeave(tv, 'the search');
	},

	async 'descriptions turned off, which the server says late'(tv, server) {
		const LATE_MS = 7000;
		const isOff = 'Searching by description is turned off on this server. The filters work without it.';
		changes.setRecognition('off');
		await openPhotos(tv, server);
		server.delays.set('/server/features', LATE_MS);
		const lookForPhotos = async () => {
			await tv.choose('Type');
			await tv.choose('Photos', 'vertically');
			await tv.expectFocusOnPhoto(0);
		};

		// The keyboard was open.
		await openView(tv, 'Search');
		await tv.press('ok');
		await tv.expectNoText(isOff);
		await tv.wait(LATE_MS);
		await tv.expectText(isOff);
		await tv.expectFocus('Person');
		await lookForPhotos();
		await tv.press('back');
		await tv.expectFocus('Person');

		// A photo was: Back closes one thing at a time.
		await tv.relaunch();
		await tv.expectFocusOnPhoto(0);
		await openView(tv, 'Search');
		await lookForPhotos();
		await tv.press('ok');
		await tv.expectPicture(0);
		await tv.expectNoText(isOff);
		await tv.wait(LATE_MS);
		await tv.press('back');
		await tv.expectText(isOff);
		await tv.expectFocusOnPhoto(0);
		await tv.press('back');
		await tv.expectFocus('Person');
	},

	async 'search made again before the answer'(tv, server) {
		await openPhotos(tv, server);
		await openView(tv, 'Search');
		server.delays.set('/search/smart', 2500);
		await tv.typeIn(DESCRIBE, 'beach');
		await tv.expectText('Searching…');
		server.delays.clear();
		await tv.press('right ok');
		await tv.expectFocus(DESCRIBE);
		await tv.expectNoText('Searching…');
		await tv.choose('Family meal', 'vertically');
		const [first] = FAMILY_MEALS;
		await tv.expectFocusOnPhoto(first);
		await tv.wait(3000);
		await tv.expectFocusOnPhoto(first);
		await expectPhotosOf(tv, (number) => FAMILY_MEALS.includes(number), 'family meals');

		// Left before the answer.
		await expectBackToSearch(tv);
		server.delays.set('/search/smart', 2000);
		await tv.typeIn(DESCRIBE, 'beach');
		await tv.expectText('Searching…');
		await tv.press('back');
		await tv.expectFocus(DESCRIBE);
		await tv.wait(2500);
		await tv.expectFocus(DESCRIBE);
		await tv.expect('no photo', async () => (await tv.photos()).length === 0);

		// In the menu when it comes: the user is on the way to another view.
		await tv.typeIn(DESCRIBE, 'beach');
		await tv.expectText('Searching…');
		await tv.press('left left');
		await tv.expect('the focus in the menu', async () => isInMenu(await tv.settle()));
		await tv.expectText(`${BEACH.length} results`);
		await tv.wait(500);
		await tv.expect('the focus still there', async () => isInMenu(await tv.focus()));
	},

	async 'results deleted on the server'(tv, server) {
		const [first, second, third] = BEACH;
		await openPhotos(tv, server);
		await openView(tv, 'Search');
		await tv.typeIn(DESCRIBE, 'beach');
		await tv.expectFocusOnPhoto(first);
		await tv.press('right');
		await tv.expectFocusOnPhoto(second);
		changes.remove(first);
		await tv.leaveAndComeBack();
		await tv.expectText(`${BEACH.length - 1} results`);
		await tv.expectFocusOnPhoto(second);

		// On the whole screen, it stays until the user moves on.
		await tv.press('ok');
		await tv.expectPicture(second);
		changes.remove(second);
		await tv.leaveAndComeBack();
		await tv.wait(1000);
		await tv.expectPicture(second);
		await tv.press('right');
		await tv.expectPicture(third);
		await tv.press('back');
		await tv.expectFocusOnPhoto(third);
		await tv.expectText(`${BEACH.length - 2} results`);

		// Nor does it go when nothing is left behind it.
		await tv.press('ok');
		await tv.expectPicture(third);
		for (const number of BEACH.slice(2)) changes.remove(number);
		await tv.leaveAndComeBack();
		await tv.wait(1000);
		await tv.expectPicture(third);
		await tv.press('back');
		await tv.expectText('No results found.');
		await tv.expectFocus('beach');
	},

	async 'photos of a person'(tv, server) {
		const [zoe, max, stranger] = people;
		await openPhotos(tv, server);
		await openView(tv, 'Search');
		for (const {name} of [zoe, max]) await tv.expect(`the face of ${name}`, async () => !!(await tv.control(name))?.hasPicture);
		await tv.expectNoText(stranger.name);
		await tv.choose(zoe.name);
		await tv.expectFocusOnPhoto(zoe.photos[0].number);
		await expectPhotosOf(tv, (number) => zoe.photos.some((photo) => photo.number === number), zoe.name);
		await tv.press('back');
		await tv.expectFocus(zoe.name);
		await tv.expect('no photo', async () => (await tv.photos()).length === 0);
	},

	async 'recent months that come in late'(tv, server) {
		// Few photos a month: several months show at once.
		const [, max] = people;
		await openPhotos(tv, server);
		await openView(tv, 'Search');
		await tv.goTo(max.name);
		// November, last to come in, takes its place between December and the photo in focus.
		server.delays.set('timeBucket=2025-12-01', 3000);
		server.delays.set('timeBucket=2025-11-01', 3600);
		await tv.press('ok');
		await tv.expect('photos of the months before', async () => (await tv.photos()).length > 0);
		await tv.press('down');
		const {photo} = await tv.focus();
		if (photo === null || ['Dec 2025', 'Nov 2025'].includes(monthOf(photo))) throw new Error(`the focus is on photo ${photo}: the journey proves nothing`);
		await tv.wait(4000);
		await tv.expectFocusOnPhoto(photo);
		// Those months are there, above.
		await tv.expect('the focus on the newest photos', async () => {
			const {photo: above} = await tv.settle();
			if (monthOf(above) === 'Dec 2025') return true;
			await tv.press('up');
			return `photo ${above}`;
		});
	},

	async 'photos that come in and go'(tv, server) {
		await openPhotos(tv, server);
		// At the very top, a new photo shows by itself, and the focus stays on the first one.
		const newest = changes.add('2025-12-28T22:00:00');
		await tv.leaveAndComeBack();
		await tv.expectFocusOnPhoto(newest);
		await tv.press('right');
		await tv.expectFocusOnPhoto(0);
		// Of a month that wasn't there, and whose thumbnail isn't ready.
		const next = changes.add('2026-01-03T10:00:00');
		photoOf(next).isNew = true;
		await tv.leaveAndComeBack();
		await expectPhoto(tv, next);
		await tv.expectFocusOnPhoto(0);
		photoOf(next).isNew = false;
		await tv.leaveAndComeBack();
		await tv.expect('the thumbnail once it is ready', async () => (await tv.photos()).find(({photo}) => photo === next).hasPicture);

		// The photo in focus goes: the next one takes the focus, on the way back from another view.
		changes.remove(0);
		await tv.leaveAndComeBack();
		await tv.expectFocusOnPhoto(1);
		await openView(tv, 'Albums');
		await tv.expectText('Garden');
		changes.remove(newest, next);
		await openView(tv, 'Photos');
		await tv.expect('photo 1 to come first', async () => numbersIn(await tv.photos())[0] === 1 || numbersIn(await tv.photos()).join(' '));
	},

	async 'leaving Photos during a check'(tv, server) {
		await openPhotos(tv, server);
		// The months are asked for before the change, and the arrows of the way to Albums and back put off their showing.
		server.delays.set('/timeline/bucket?', 300);
		server.asked.length = 0;
		await tv.leaveAndComeBack();
		await tv.expect('the months to be asked for', async () => server.asked.includes('/api/timeline/bucket'));
		await openView(tv, 'Albums');
		await tv.expectText('Garden');
		changes.remove(0);
		await openView(tv, 'Photos');
		await tv.expect('photo 1 to come first', async () => numbersIn(await tv.photos())[0] === 1 || numbersIn(await tv.photos()).join(' '));

		// Nor does the first reading after another choice, whose photos the ones before stand in for.
		await openSettings(tv, 'Display');
		await tv.press('right');
		await tv.choose('Photos from partners', 'vertically');
		server.asked.length = 0;
		await openView(tv, 'Photos');
		await tv.expect('the months to be asked for', async () => server.asked.includes('/api/timeline/bucket'));
		await openView(tv, 'Albums');
		await tv.expectText('Garden');
		changes.remove(1);
		await openView(tv, 'Photos');
		await tv.expect('photo 2 to come first', async () => numbersIn(await tv.photos())[0] === 2 || numbersIn(await tv.photos()).join(' '));
	},

	async 'changes far from the first photos'(tv, server) {
		await openPhotos(tv, server);
		await tv.hold('down', 2500);
		await tv.wait(1500);
		const before = await tv.settle();
		const shown = await tv.photos();
		const isSame = async (photo) => {
			const seen = (await tv.photos()).find((candidate) => candidate.photo === photo.photo);
			return !!seen && Math.abs(seen.box.top - photo.box.top) <= 1 && Math.abs(seen.box.left - photo.box.left) <= 1;
		};
		// Above: a new month, a month that goes, a month that changes. On the screen itself: nothing moves.
		changes.add('2026-01-03T10:00:00');
		changes.add('2025-12-29T10:00:00');
		changes.remove(...photos.filter(({number}) => monthOf(number) === 'Nov 2025').map(({number}) => number));
		await tv.leaveAndComeBack();
		await tv.wait(1500);
		await tv.expectFocusOnPhoto(before.photo);
		for (const photo of shown) if (!(await isSame(photo))) throw new Error(`photo ${photo.photo} has moved`);

		// Last of its day or not, the photo in focus leaves it to one next to it.
		const {takenAt} = photoOf(before.photo);
		const day = photos.filter((photo) => photo.takenAt.slice(0, 10) === takenAt.slice(0, 10)).map(({number}) => number);
		const place = day.indexOf(before.photo);
		changes.remove(before.photo);
		await tv.leaveAndComeBack();
		await tv.expectFocusOnPhoto(day[place + 1] ?? day[place - 1] ?? before.photo + 1);
		await tv.hold('up', 5000);
		await tv.expect('the new month at the top', async () => numbersIn(await tv.photos()).includes(9000));
	},

	async 'an album and a person that change'(tv, server) {
		const [first, second] = album('Lighthouse');
		const [zoe] = people;
		await openPhotos(tv, server);
		await openAlbum(tv, 'Lighthouse');
		await tv.expectText('8 items');
		await tv.press('back');
		await tv.expectFocus('Lighthouse');
		const lighthouse = albums.find(({name}) => name === 'Lighthouse');
		const added = changes.add('2025-12-20T09:00:00', lighthouse);
		await tv.press('ok');
		await tv.expectFocusOnPhoto(added);
		await tv.expectText('9 items');
		changes.remove(added, first);
		await tv.leaveAndComeBack();
		await tv.expectFocusOnPhoto(second);
		await tv.expectText('7 items');
		changes.remove(...album('Lighthouse'));
		await tv.leaveAndComeBack();
		await tv.expectText('This album is empty.');
		await tv.press('back');
		await tv.expectFocus('Lighthouse');

		await openView(tv, 'Search');
		await tv.choose(zoe.name);
		await expectPhoto(tv, zoe.photos[0].number);
		const portrait = changes.add('2025-12-30T09:00:00', zoe);
		await tv.leaveAndComeBack();
		await expectPhoto(tv, portrait);
	},

	async 'an album put in another order'(tv, server) {
		const [, second] = album('Harbour');
		await openPhotos(tv, server);
		await openAlbum(tv, 'Harbour');
		await tv.press('right');
		await tv.expectFocusOnPhoto(second);
		changes.sort('Harbour', 'asc');
		await tv.leaveAndComeBack();
		await tv.wait(1500);
		await tv.expectFocusOnPhoto(second);
		await tv.press('ok');
		await tv.expectPicture(second);
		await tv.leaveAndComeBack();
		await tv.wait(1500);
		await tv.expectPicture(second);
		await tv.press('back');
		await tv.expectFocusOnPhoto(second);
		await tv.press('back');
		await tv.expectFocus('Harbour');

		// The new order is there the next time.
		await tv.press('ok');
		await tv.expectFocusOnPhoto(album('Harbour').pop());
	},

	async 'photo deleted while on the whole screen'(tv, server) {
		await openPhotos(tv, server, {immich_slideshow: {intervalSeconds: 5, order: 'sequential'}});
		await tv.press('right right ok');
		await tv.expectPicture(2);
		const newest = changes.add('2025-12-28T22:00:00');
		changes.remove(2, 4);
		await tv.leaveAndComeBack();
		await tv.wait(1500);
		await tv.expectPicture(2);
		await tv.press('left right');
		await tv.expectPicture(2);
		await tv.expectText(`3 / ${TIMELINE.length}`);
		await tv.press('back');
		await expectPhoto(tv, newest);
		await tv.expectFocusOnPhoto(3);

		// The slideshow goes over one that goes while it runs.
		await tv.press('ok');
		await tv.expectPicture(3);
		await tv.press('down');
		await tv.chooseIcon('Slideshow');
		await tv.expectText('Pause');
		changes.remove(6);
		await tv.expect('the photo after the one deleted', async () => (await tv.picture())?.photo === 7, 20000);
		await tv.press('back');
		await tv.expectNoText('Pause');
		await tv.press('back');
		await tv.expectFocusOnPhoto(7);
	},

	async 'server down during a check'(tv, server) {
		await openPhotos(tv, server);
		await tv.press('right');
		const shown = numbersIn(await tv.photos());
		changes.remove(1);
		for (const outage of ['/timeline/buckets', '/timeline/bucket?']) {
			server.outages.clear();
			server.outages.add(outage);
			await tv.leaveAndComeBack();
			await tv.wait(5000);
			await tv.expectFocusOnPhoto(1);
			await tv.expectNoText('Try again');
			if (numbersIn(await tv.photos()).join() !== shown.join()) throw new Error('the photos on screen have changed');
		}
		server.outages.clear();
		await tv.leaveAndComeBack();
		await tv.expectFocusOnPhoto(2);

		// A month below the screen changes, and can't be read: its photos stay.
		const october = photos.filter(({number}) => monthOf(number) === 'Oct 2025').map(({number}) => number);
		changes.remove(october[0]);
		server.outages.add('timeBucket=2025-10');
		await tv.leaveAndComeBack();
		await tv.wait(1500);
		for (let i = 0; i < 40 && !october.includes((await tv.settle())?.photo); i++) await tv.press('down');
		await expectPhoto(tv, october[0]);
		await tv.wait(5000);
		await tv.expectNoText('Try again');
		await expectPhoto(tv, october[0]);
		server.outages.clear();
		await tv.leaveAndComeBack();
		await tv.expect(`photo ${october[0]} to go`, async () => !numbersIn(await tv.photos()).includes(october[0]));
	},

	async 'server down at launch'(tv, server) {
		server.outages.add('/timeline/buckets');
		await tv.launch(remember(keyAccount(server, alice)));
		await tv.expectText('Try again');
		await tv.expectFocus('Try again');
		// The app tries again by itself: nothing moves.
		await tv.leaveAndComeBack();
		for (let i = 0; i < 60; i++) {
			const {label} = (await tv.focus()) ?? {};
			if (label !== 'Try again') throw new Error(`the focus went from "Try again" to ${label ?? 'nothing'}`);
			await tv.wait(100);
		}
		server.outages.clear();
		await tv.press('ok');
		await tv.expectFocusOnPhoto(0);
	},

	async 'switch accounts'(tv, server) {
		await openPhotos(tv, server, remember(keyAccount(server, alice), passwordAccount(server, bob)));
		await tv.choose('Account');
		await tv.expectText('Accounts');
		await tv.press('back');
		await tv.expectNoText('Accounts');
		await tv.expectFocus('Account');
		await tv.press('ok');
		await tv.choose(bob.email);
		await tv.expectFocusOnPhoto(photos.find(({owner}) => owner === bob).number);
		await expectPhotosOf(tv, isBobs, 'Bob');
		await openView(tv, 'Albums');
		await tv.expectText('Family reunion');
		await tv.expectNoText('Garden');

		await tv.relaunch();
		await expectPhotosOf(tv, isBobs, 'Bob');
	},

	async 'sign out'(tv, server) {
		await openPhotos(tv, server, remember(keyAccount(server, alice), passwordAccount(server, bob)));
		await tv.choose('Account');
		await tv.choose('Sign out', 'vertically');
		await tv.expectFocus('Cancel');
		await tv.press('back');
		await tv.expectFocus('Sign out');
		await tv.press('ok');
		await tv.choose('Sign out', 'vertically');
		// The other account opens behind the panel.
		await tv.wait(DOUBLE_PRESS_MS);
		await tv.press('back');
		await tv.expectFocusOnPhoto(photos.find(({owner}) => owner === bob).number);
		await expectPhotosOf(tv, isBobs, 'Bob');

		await tv.choose('Account');
		await tv.choose('Sign out', 'vertically');
		await tv.choose('Sign out', 'vertically');
		await tv.expectText('Welcome to Immich for TV');
		await tv.expectFocus('Add account');
		const {accounts} = await tv.stored('immich_accounts');
		if (accounts.length) throw new Error(`${accounts.length} account still stored`);
		await expectBackToLeave(tv, 'the welcome screen');
	},

	async 'the menu in every language'(tv, server) {
		const labels = {
			'en-US': ['Photos', 'Explore', 'Albums', 'Favorites', 'Search', 'Settings', 'Account'],
			'fr-FR': ['Photos', 'Explorer', 'Albums', 'Favoris', 'Recherche', 'Réglages', 'Compte'],
			'pl-PL': ['Zdjęcia', 'Odkrywaj', 'Albumy', 'Ulubione', 'Szukaj', 'Ustawienia', 'Konto'],
		};
		for (const [language, expected] of Object.entries(labels)) {
			await openPhotos(tv, server, {e2e_tv_language: language});
			const menu = (await tv.controls()).filter(isInMenu);
			const found = menu.flatMap(({texts}) => texts.map(({text}) => text).pop());
			if (`${found}` !== `${expected}`) throw new Error(`the menu says ${found.join(', ')}`);
			for (const {box, texts} of menu) {
				for (const {text, box: inner} of texts) {
					if (inner.left < box.left || inner.right > box.right - 4 || inner.top < box.top || inner.bottom > box.bottom) {
						throw new Error(`"${text}" sticks out of its button: ${JSON.stringify({text: inner, button: box})}`);
					}
				}
			}
		}
	},

	async 'around the settings'(tv, server) {
		await openPhotos(tv, server);
		await openView(tv, 'Settings');
		await tv.expectFocus('Accounts');
		await tv.expectText('Manage accounts');
		// Each category shows its options as the focus goes by.
		for (const [category, option] of [['Display', 'Thumbnail size'], ['Slideshow', 'Time per photo'], ['Language and region', 'Time format'], ['About and help', 'Test the connection']]) {
			await tv.press('down');
			await tv.expectFocus(category);
			await tv.expectText(option);
		}
		await tv.press('down');
		await tv.expectFocus('About and help');
		await tv.press('up up up');
		await tv.expectFocus('Display');

		// Right goes in, on the choice made. Down and up stay among the options, left and Back return to the category.
		await tv.press('right');
		await tv.expectFocus('Thumbnail size Medium');
		await tv.press('up');
		await tv.expectFocus('Thumbnail size Medium');
		for (const option of ['Photos from partners', 'Date and place on the photo', 'Play videos Auto', 'Reduce motion', 'Reduce motion']) {
			await tv.press('down');
			await tv.expectFocus(option);
		}
		await tv.press('left');
		await tv.expectFocus('Display');
		await tv.press('ok');
		await tv.expectFocus('Reduce motion');
		await tv.press('back');
		await tv.expectFocus('Display');
		await expectBackToLeave(tv, 'the settings');
		await tv.press('left');
		await tv.expectFocus('Settings');

		await tv.press('right');
		await tv.goTo('Accounts', 'vertically');
		await tv.press('right ok');
		await tv.expectText('Add account');
		await tv.press('back');
		await tv.expectFocus('Manage accounts');
	},

	async 'thumbnails of another size'(tv, server) {
		await openPhotos(tv, server);
		await tv.hold('down', 2500);
		await tv.wait(1500);
		const monthInRail = async () => (await tv.monthRail()).value;
		const isRailRight = async () => {
			const [top] = await tv.photos();
			return (await monthInRail()) === monthOf(top.photo) || `${await monthInRail()}, not ${monthOf(top.photo)}`;
		};
		/**
		 * Goes to the menu, and answers the last photo in focus on the way. Not one of the last row: once larger, it
		 * would have to come up for its whole height to show.
		 */
		const leavePhotos = async () => {
			await tv.press('up');
			let last = null;
			for (let focus = await tv.settle(); focus.photo !== null; focus = await tv.settle()) {
				last = focus.photo;
				await tv.press('left');
			}
			return (await tv.photos()).find(({photo}) => photo === last);
		};
		const heights = {};
		const counts = {};
		for (const size of ['Small', 'Large', 'Medium']) {
			const {photo, box} = await leavePhotos();
			await openSettings(tv, 'Display');
			await tv.press('right');
			await tv.goTo(size);
			await tv.press('ok');
			await tv.expect(`${size} as the size chosen`, async () => (await tv.focus()).isChecked);
			await openView(tv, 'Photos');
			await expectPhoto(tv, photo);
			const now = (await tv.photos()).find((candidate) => candidate.photo === photo).box;
			// Up to 2% of its height goes above that: the photo in focus grows by 4%, and may still be growing.
			const rise = box.top - now.top;
			if (rise < -2 || rise > 2 + (now.bottom - now.top) * 0.02) throw new Error(`${size}: photo ${photo} went from ${box.top} to ${now.top}`);
			heights[size] = now.bottom - now.top;
			counts[size] = (await tv.photos()).length;
			await tv.expect('the date rail on the month on screen', isRailRight);
			await tv.expect('every photo on screen to load', async () => (await tv.photos()).every(({hasPicture}) => hasPicture));
			await tv.expectFocusOnPhoto(photo);
			await tv.hold('down', 1000);
			await tv.settle();
			await tv.expect('the date rail to follow', isRailRight);
			await tv.expectFocusOnPhoto((await tv.focus()).photo);
		}
		if (!(heights.Small < heights.Medium && heights.Medium < heights.Large)) throw new Error(`heights: ${JSON.stringify(heights)}`);
		if (!(counts.Small > counts.Medium && counts.Medium > counts.Large)) throw new Error(`photos on screen: ${JSON.stringify(counts)}`);
		await tv.relaunch();
		await expectPhoto(tv, 0);
		await openSettings(tv, 'Display');
		await tv.press('right');
		await tv.expectFocus('Thumbnail size Medium');
	},

	async 'photos of a partner'(tv, server) {
		changes.sharePhotos(bob, alice);
		const [first] = photos.filter(({owner}) => owner === bob);
		await openPhotos(tv, server, {immich_slideshow: {intervalSeconds: 5, order: 'shuffle'}});
		const goToJune = async () => {
			for (let i = 0; i < 10 && (await tv.settle()).role !== 'scrollbar'; i++) await tv.press('right');
			for (let i = 0; i < 36 && (await tv.focus()).value !== 'Jun 2024'; i++) await tv.press((await tv.focus()).value > '' ? 'down' : 'up');
			await tv.press('ok');
			await tv.expect('the photos of June 2024', async () => (await tv.photos()).some(({photo}) => monthOf(photo) === 'Jun 2024'));
		};
		await goToJune();
		await tv.expect('photos of both', async () => {
			const numbers = numbersIn(await tv.photos());
			return numbers.some(isBobs) && numbers.some(isAlices);
		});
		await openSettings(tv, 'Display');
		await tv.press('right');
		await tv.choose('Photos from partners', 'vertically');
		await tv.expect('the switch off', async () => !(await tv.focus()).isChecked);
		await openView(tv, 'Photos');
		await tv.expect('the photos of June 2024', async () => (await tv.photos()).some(({photo}) => monthOf(photo) === 'Jun 2024'));
		await expectPhotosOf(tv, isAlices, 'Alice');

		// The slideshow at random too: the server would draw among those of Bob.
		await tv.press('ok');
		await tv.expect('a photo on the whole screen', async () => !!(await tv.picture()));
		await tv.press('down');
		await tv.chooseIcon('Slideshow');
		await tv.expectText('Pause');
		// Once the controls have faded out, right goes to the next photo.
		await tv.expectNoText('Pause');
		const shown = new Set();
		for (let i = 0; i < 12; i++) {
			await tv.wait(400);
			const picture = await tv.picture();
			if (picture) shown.add(picture.photo);
			await tv.press('right');
		}
		if (shown.size < 3 || [...shown].some(isBobs)) throw new Error(`the slideshow showed ${[...shown].join(', ')}`);
		await tv.press('back back');

		// Only Photos leaves them out: a search finds them, as the page of a person or a place does.
		await openView(tv, 'Search');
		await tv.choose('Date');
		await tv.choose('2024', 'vertically');
		await tv.expectText(`${photos.filter(({owner, takenAt}) => [alice, bob].includes(owner) && takenAt.startsWith('2024')).length} results`);

		await tv.relaunch();
		await expectPhoto(tv, 0);
		await openSettings(tv, 'Display');
		await tv.press('right');
		await tv.choose('Photos from partners', 'vertically');
		await openView(tv, 'Photos');
		await expectPhoto(tv, 0);
		await goToJune();
		await expectPhoto(tv, first.number);
	},

	async 'settings of the viewer'(tv, server) {
		const [photo, video] = album('Concert');
		const time = `${Number(photoOf(photo).takenAt.slice(11, 13)) - 12}:00 PM`;
		await openPhotos(tv, server);
		await openSettings(tv, 'Display');
		await tv.press('right');
		await tv.goTo('On OK', 'vertically');
		await tv.press('ok');
		await openSettings(tv, 'Language and region');
		await tv.press('right');
		await tv.goTo('12 h', 'vertically');
		await tv.press('ok');

		await openAlbum(tv, 'Concert');
		await tv.press('ok');
		await tv.expectText(time);
		await tv.press('right');
		await tv.expectPicture(video);
		// The controls fade out: OK plays the video all the same, at the first press.
		await tv.wait(5000);
		if (await tv.video()) throw new Error('the video did not wait');
		await tv.press('ok');
		await tv.expect('the video to play', async () => {
			const seen = await tv.video();
			return !!seen && seen.photo === video && !seen.isPaused && seen.time > 0.3;
		});
		await tv.press('ok ok');
		await tv.expect('the video to pause', async () => (await tv.video()).isPaused);
		await tv.press('back back');
		await tv.expectFocusOnPhoto(video);
		await tv.press('back');

		await openSettings(tv, 'Display');
		await tv.press('right');
		await tv.choose('Date and place on the photo', 'vertically');
		await openAlbum(tv, 'Concert');
		await tv.press('ok');
		await tv.expectText('1 / 3');
		await tv.expectNoText(time);
	},

	async 'settings of the slideshow'(tv, server) {
		const [first, second] = album('Lighthouse');
		await openPhotos(tv, server);
		await openSettings(tv, 'Slideshow');
		await tv.press('right');
		await tv.expectFocus('Time per photo 10 s');
		await tv.choose('5 s');
		await openAlbum(tv, 'Lighthouse');
		await tv.choose('Slideshow', 'vertically');
		await tv.expectPicture(first);
		await tv.expectText('5 s');
		await tv.expect('the next photo by itself', async () => (await tv.picture())?.photo === second, 8000);
		// Its own buttons still change them.
		await tv.press('ok');
		await tv.chooseIcon('Shuffle off');
		await tv.expect('the order in the storage', async () => (await tv.stored('immich_slideshow')).order === 'shuffle');
		await tv.press('back back');
		await openSettings(tv, 'Slideshow');
		await tv.press('right down');
		await tv.expectFocus('Order Shuffle');
		await tv.expect('the order chosen', async () => (await tv.focus()).isChecked);
	},

	async 'another language'(tv, server) {
		await openPhotos(tv, server);
		await openSettings(tv, 'Language and region');
		await tv.press('right');
		await tv.expectFocus('Language TV language');
		await tv.choose('Français');
		await tv.expectText('Réglages');
		await tv.expectText('Langue et région');
		await tv.expectFocus('Langue Français');
		await tv.relaunch();
		await tv.expectText('Recherche');
		await openView(tv, 'Réglages');
		await tv.goTo('Langue et région', 'vertically');
		await tv.press('right');
		await tv.expectFocus('Langue Français');
		await tv.choose('Langue de la TV');
		await tv.expectText('Settings');
	},

	async 'less motion'(tv, server) {
		await openPhotos(tv, server);
		const widthOf = async (number) => {
			const {box} = (await tv.photos()).find(({photo}) => photo === number);
			return Math.round(box.right - box.left);
		};
		const growth = async () => {
			await tv.wait(400);
			const inFocus = await widthOf(0);
			await tv.press('right');
			await tv.wait(400);
			const before = inFocus - (await widthOf(0));
			await tv.press('left');
			await tv.expectFocusOnPhoto(0);
			return before;
		};
		// Sandstone's buttons, those of the viewer here, have styles of their own.
		const movesButton = async () => {
			await tv.press('ok');
			await tv.expectPicture(0);
			await tv.press('down');
			await tv.wait(60);
			const moves = await tv.hasFocusGrown();
			await tv.press('back');
			await tv.expectFocusOnPhoto(0);
			return moves;
		};
		if (!((await growth()) > 0)) throw new Error('the photo in focus does not grow');
		if (!(await movesButton())) throw new Error('the button in focus does not grow');
		await openSettings(tv, 'Display');
		await tv.press('right');
		await tv.choose('Reduce motion', 'vertically');
		await openView(tv, 'Photos');
		await tv.expectFocusOnPhoto(0);
		if ((await growth()) !== 0) throw new Error('the photo in focus still grows');
		if (await movesButton()) throw new Error('the button in focus still grows');
	},

	async 'connection test'(tv, server) {
		await openPhotos(tv, server);
		await openSettings(tv, 'About and help');
		await tv.expect('the version of the server', async () => (await tv.texts()).some((text) => /^[234]\.\d+\.\d+$/.test(text)));
		await tv.expect('its answer', async () => (await tv.texts()).some((text) => /^The server answers in \d+ ms$/.test(text)));
		await tv.press('right');
		await tv.expectFocus('Test the connection');
		server.outages.add('/server/version');
		await tv.press('ok');
		await tv.expectText('Server unavailable. Please try again later.');
		server.outages.clear();
		server.delays.set('/server/version', 700);
		await tv.press('ok');
		await tv.expectText('Testing…');
		await tv.expect('its answer', async () => (await tv.texts()).some((text) => /^The server answers in [789]\d\d ms$/.test(text)));
		await tv.expectFocus('Test the connection');
	},

	async 'a TV in French'(tv, server) {
		await tv.launch({e2e_tv_language: 'fr-FR'});
		await tv.wait(DOUBLE_PRESS_MS);
		await tv.choose('Ajouter un compte');
		await tv.choose('Clé API', 'vertically');
		await tv.fill('Adresse du serveur', server.apiUrl);
		await tv.fill('Clé API', 'wrong-key');
		await tv.choose('Se connecter');
		await tv.expectText('Clé API incorrecte');
		await tv.choose('Effacer la clé API');
		await tv.fill('Clé API', alice.key);
		await tv.choose('Se connecter');
		await tv.expectFocusOnPhoto(0);

		await openView(tv, 'Explorer');
		for (const text of ['Personnes', 'Lieux', 'Bibliothèque', 'Vidéos', 'Japon']) await tv.expectText(text);
		await tv.choose('3 lieux');
		await tv.expectFocus('Kyoto');
		await tv.press('back');

		const [first] = album('Autumn walk');
		// Shown in French, sent in English: the server knows no other word.
		await openView(tv, 'Recherche');
		await tv.expectText('Idées de recherche');
		await tv.choose('Repas de famille', 'vertically');
		await tv.expectFocusOnPhoto(FAMILY_MEALS[0]);
		await tv.expectText(`${FAMILY_MEALS.length} résultats`);
		await tv.choose('Lieu', 'vertically');
		await tv.expectText('Japon');
		await tv.press('back back');

		await openAlbum(tv, 'Autumn walk');
		await tv.expectText('12 éléments');
		await tv.press('ok');
		await tv.expectText('mardi 14 octobre 2025');
		await tv.expectText('Kyoto, Japon');
		await tv.press('down');
		await tv.chooseIcon('Infos');
		for (const text of ['Japon', '1500 × 1000, 4,2 Mo', 'Retour pour fermer']) await tv.expectText(text);
		// The controls went with the panel: the first Down brings them back.
		await tv.press('back down down');
		await tv.chooseIcon('Fermer');
		await tv.expectFocusOnPhoto(first);
		await tv.press('up');
		await tv.expectFocus('Diaporama');
		await tv.press('left');
		await tv.expectFocus('Retour');
		await tv.press('ok');
		await tv.expectFocus('Autumn walk');
	},

	async 'Back held down'(tv, server) {
		await openPhotos(tv, server);
		await openAlbum(tv, 'Garden');
		await tv.press('ok');
		await tv.expectPicture(album('Garden')[0]);
		// It closes the photo, not the album behind it. Then the album, and doesn't go on to leave the app.
		await tv.hold('back', 1500);
		await tv.expectFocusOnPhoto(album('Garden')[0]);
		await tv.hold('back', 1500);
		await tv.expectFocus('Garden');
		await tv.expect('the app to stay open', async () => (await tv.exits()) === 0);
		await openView(tv, 'Photos');
		await tv.expectFocusOnPhoto(0);
		await expectBackToLeave(tv, 'the photos');
	},
};
