'use strict';
/* eslint-disable no-var -- runs on webOS 4.x's Node 0.12.2 (see lib/pairing.js) */
/* global __dirname */

// Plain-node test suite for the pairing service (no Jest: this code targets
// the TV's Node, down to 0.12.2 on webOS 4.x, and must stay runnable there).
// Run: node service/test.js

var assert = require('assert');
var fs = require('fs');
var http = require('http');
var url = require('url');
var vm = require('vm');
var compat = require('./lib/compat');
var pairing = require('./lib/pairing');
var immich = require('./lib/immich');
var serverLib = require('./lib/server');

var tests = [];
function test(name, fn) {
	tests.push({name: name, fn: fn});
}

function postJson(port, path, body) {
	return immich.postJson('http://127.0.0.1:' + port + path, body);
}

/* ── pairing.js ── */

test('session lifecycle: pending → approved → consumed', function () {
	var t0 = 1000;
	var session = pairing.createSession(t0);
	assert.strictEqual(pairing.statusOf(session, t0), 'pending');
	assert.strictEqual(session.code.length, pairing.CODE_LENGTH);

	assert.strictEqual(pairing.checkCode(session, t0, 'WRONGCOD'), 'bad_code');
	assert.strictEqual(pairing.checkCode(session, t0, session.code), 'ok');
	assert.strictEqual(pairing.checkCode(session, t0, session.code.toLowerCase()), 'ok');

	assert.ok(pairing.markApproved(session, t0, {email: 'a@b.c'}));
	assert.strictEqual(pairing.statusOf(session, t0), 'approved');
	assert.strictEqual(pairing.checkCode(session, t0, session.code), 'not_pending');

	var result = pairing.consumeResult(session);
	assert.strictEqual(result.email, 'a@b.c');
	assert.strictEqual(pairing.consumeResult(session), null, 'result is single-delivery');
	assert.strictEqual(pairing.statusOf(session, t0), 'consumed');
});

test('session expires by time', function () {
	var t0 = 1000;
	var session = pairing.createSession(t0);
	var later = t0 + pairing.SESSION_TTL_MS;
	assert.strictEqual(pairing.statusOf(session, later), 'expired');
	assert.strictEqual(pairing.checkCode(session, later, session.code), 'expired');
	assert.strictEqual(pairing.markApproved(session, later, {}), false);
});

test('repeated bad codes burn the session', function () {
	var t0 = 1000;
	var session = pairing.createSession(t0);
	for (var i = 0; i < pairing.MAX_CODE_FAILURES; i++) {
		pairing.checkCode(session, t0, 'XXXXXXXX');
	}
	assert.strictEqual(pairing.statusOf(session, t0), 'expired');
});

test('no session behaves as expired', function () {
	assert.strictEqual(pairing.statusOf(null, 0), 'none');
	assert.strictEqual(pairing.checkCode(null, 0, 'ANYTHING'), 'expired');
});

test('codes avoid ambiguous characters', function () {
	assert.ok(!/[0O1IL]/.test(pairing.CODE_ALPHABET));
});

/* ── immich.js ── */

test('apiUrl mirrors APIClient normalization', function () {
	assert.strictEqual(immich.apiUrl('https://x.com'), 'https://x.com/api');
	assert.strictEqual(immich.apiUrl('https://x.com/'), 'https://x.com/api');
	assert.strictEqual(immich.apiUrl('https://x.com/api'), 'https://x.com/api');
	assert.strictEqual(immich.apiUrl('  https://x.com//  '), 'https://x.com/api');
});

test('login rejects non-http URLs without a network call', function () {
	return immich.login('ftp://x', 'a', 'b').then(function (res) {
		assert.strictEqual(res.ok, false);
		assert.strictEqual(res.error, 'url_scheme');
	});
});

test('login tells a server without password sign-in from a wrong password', function () {
	var message = 'Password login has been disabled';
	var stub = http.createServer(function (req, res) {
		res.writeHead(401, {'Content-Type': 'application/json'});
		res.end(JSON.stringify({message: message}));
	});
	return new Promise(function (resolve) {
		stub.listen(0, '127.0.0.1', resolve);
	}).then(function () {
		var address = 'http://127.0.0.1:' + stub.address().port;
		return immich.login(address, 'a@b.c', 'p').then(function (res) {
			assert.strictEqual(res.ok, false);
			assert.strictEqual(res.error, 'no_passwords');
			message = 'Incorrect email or password';
			return immich.login(address, 'a@b.c', 'p');
		});
	}).then(function (res) {
		assert.strictEqual(res.error, 'bad_password');
		stub.close();
	});
});

/* ── end-to-end against a stub Immich ── */

function answerToken(req, res) {
	res.writeHead(201, {'Content-Type': 'application/json'});
	res.end('{"accessToken":"tok123"}');
}

function withServers(stubHandler, body) {
	var session = null;
	var stub = http.createServer(stubHandler);
	var pairingServer = serverLib.createPairingServer({
		getSession: function () {
			return session;
		}
	});
	return new Promise(function (resolve) {
		stub.listen(0, '127.0.0.1', function () {
			pairingServer.listen(0, '127.0.0.1', function () {
				resolve({
					stubPort: stub.address().port,
					pairingPort: pairingServer.address().port,
					setSession: function (s) {
						session = s;
					}
				});
			});
		});
	}).then(function (ctx) {
		return Promise.resolve(body(ctx)).then(
			function () {
				stub.close();
				pairingServer.close();
			},
			function (err) {
				stub.close();
				pairingServer.close();
				throw err;
			}
		);
	});
}

test('approve: full happy path stores token and pending→approved', function () {
	return withServers(
		function (req, res) {
			assert.strictEqual(req.url, '/api/auth/login');
			res.writeHead(201, {'Content-Type': 'application/json'});
			res.end(JSON.stringify({accessToken: 'tok123'}));
		},
		function (ctx) {
			var session = pairing.createSession(Date.now());
			ctx.setSession(session);
			return postJson(ctx.pairingPort, '/approve', {
				code: session.code,
				serverUrl: 'http://127.0.0.1:' + ctx.stubPort,
				email: 'q@e.fr',
				password: 'secret'
			}).then(function (res) {
				assert.strictEqual(res.status, 200);
				assert.strictEqual(res.json.ok, true);
				var result = pairing.consumeResult(session);
				assert.strictEqual(result.accessToken, 'tok123');
				assert.strictEqual(result.email, 'q@e.fr');
				assert.strictEqual(result.baseUrl, 'http://127.0.0.1:' + ctx.stubPort);
			});
		}
	);
});

test('approve: a scheme capitalised by the phone keyboard is accepted', function () {
	return withServers(answerToken, function (ctx) {
		var session = pairing.createSession(Date.now());
		ctx.setSession(session);
		return postJson(ctx.pairingPort, '/approve', {
			code: session.code,
			serverUrl: 'Http://127.0.0.1:' + ctx.stubPort,
			email: 'q@e.fr',
			password: 'secret'
		}).then(function (res) {
			assert.deepEqual(res.json, {ok: true});
			assert.strictEqual(pairing.consumeResult(session).accessToken, 'tok123');
		});
	});
});

test('approve: the phone is not told it worked when the TV left meanwhile, or the code ran out', function () {
	function approveWhile(meanwhile) {
		return withServers(
			function (req, res) {
				meanwhile.now();
				answerToken(req, res);
			},
			function (ctx) {
				var session = pairing.createSession(Date.now());
				ctx.setSession(session);
				meanwhile.now = function () { meanwhile.act(ctx, session); };
				return postJson(ctx.pairingPort, '/approve', {
					code: session.code,
					serverUrl: 'http://127.0.0.1:' + ctx.stubPort,
					email: 'q@e.fr',
					password: 'secret'
				}).then(function (res) {
					assert.strictEqual(res.json.ok, false);
					assert.strictEqual(res.json.error, 'expired');
					assert.strictEqual(session.result, null);
				});
			}
		);
	}
	return approveWhile({act: function (ctx) { ctx.setSession(null); }}).then(function () {
		return approveWhile({act: function (ctx, session) { session.expiresAt = 0; }});
	});
});

test('approve: wrong password leaves the session pending for a retry', function () {
	return withServers(
		function (req, res) {
			res.writeHead(401);
			res.end('{}');
		},
		function (ctx) {
			var session = pairing.createSession(Date.now());
			ctx.setSession(session);
			return postJson(ctx.pairingPort, '/approve', {
				code: session.code,
				serverUrl: 'http://127.0.0.1:' + ctx.stubPort,
				email: 'q@e.fr',
				password: 'nope'
			}).then(function (res) {
				assert.strictEqual(res.status, 401);
				assert.strictEqual(res.json.error, 'bad_password');
				assert.strictEqual(pairing.statusOf(session, Date.now()), 'pending');
			});
		}
	);
});

test('approve: wrong code never reaches Immich', function () {
	return withServers(
		function () {
			throw new Error('stub must not be called');
		},
		function (ctx) {
			var session = pairing.createSession(Date.now());
			ctx.setSession(session);
			return postJson(ctx.pairingPort, '/approve', {
				code: 'WRONGCOD',
				serverUrl: 'http://127.0.0.1:' + ctx.stubPort,
				email: 'q@e.fr',
				password: 'x'
			}).then(function (res) {
				assert.strictEqual(res.status, 400);
				assert.strictEqual(res.json.error, 'bad_code');
			});
		}
	);
});

test('approve: missing fields → 400', function () {
	return withServers(
		function () {},
		function (ctx) {
			return postJson(ctx.pairingPort, '/approve', {code: 'X'}).then(function (res) {
				assert.strictEqual(res.status, 400);
			});
		}
	);
});

test('GET / serves the sign-in page', function () {
	return withServers(
		function () {},
		function (ctx) {
			return new Promise(function (resolve, reject) {
				http.get('http://127.0.0.1:' + ctx.pairingPort + '/?c=ABCD2345', function (res) {
					var data = '';
					res.on('data', function (c) {
						data += c;
					});
					res.on('end', function () {
						try {
							assert.strictEqual(res.statusCode, 200);
							assert.ok(/Sign in to your TV/.test(data));
							resolve();
						} catch (e) {
							reject(e);
						}
					});
				});
			});
		}
	);
});

test('approve: the status of a server in trouble reaches the phone', function () {
	return withServers(
		function (req, res) {
			res.writeHead(502);
			res.end('<html>Bad gateway</html>');
		},
		function (ctx) {
			var session = pairing.createSession(Date.now());
			ctx.setSession(session);
			return postJson(ctx.pairingPort, '/approve', {
				code: session.code,
				serverUrl: 'http://127.0.0.1:' + ctx.stubPort,
				email: 'q@e.fr',
				password: 'x'
			}).then(function (res) {
				assert.deepEqual(res.json, {ok: false, error: 'status', status: 502});
			});
		}
	);
});

/* ── verify.html ── */

var page = fs.readFileSync(__dirname + '/verify.html', 'utf8');

function namesOf(attribute) {
	return page.match(new RegExp(attribute + '="\\w+"', 'g')).map(function (found) {
		return found.split('"')[1];
	});
}

// Runs the page's script in just enough of a browser. `send` submits the form and gives the message shown.
function openPage(languages, answer) {
	var byId = {};
	function getElementById(id) {
		byId[id] = byId[id] || {style: {}, addEventListener: function (type, listener) { byId[id][type] = listener; }};
		return byId[id];
	}
	var filled = {'[data-text]': [], '[data-placeholder]': []};
	Object.keys(filled).forEach(function (selector) {
		filled[selector] = namesOf(selector.slice(1, -1)).map(function (name) {
			return {name: name, getAttribute: function () { return name; }};
		});
	});
	var fakeDocument = {documentElement: {}, getElementById: getElementById, querySelectorAll: function (selector) { return filled[selector]; }};
	vm.runInNewContext(/<script>([\s\S]*)<\/script>/.exec(page)[1], {
		document: fakeDocument,
		navigator: {languages: languages, language: languages[0]},
		window: {location: {search: '?c=ABCD2345'}},
		fetch: function () { return Promise.resolve({json: function () { return answer; }}); }
	});
	return {
		language: fakeDocument.documentElement.lang,
		title: fakeDocument.title,
		texts: filled['[data-text]'].map(function (node) { return node.textContent; }),
		placeholders: filled['[data-placeholder]'].map(function (node) { return node.placeholder; }),
		send: function () {
			byId.form.submit({preventDefault: function () {}});
			return new Promise(function (resolve) { setTimeout(resolve, 0); }).then(function () { return byId.error.textContent; });
		}
	};
}

test('the page speaks the first of the phone\'s languages it knows, English otherwise', function () {
	assert.strictEqual(openPage(['fr-CA', 'en']).language, 'fr');
	assert.strictEqual(openPage(['de-DE', 'fr', 'en']).language, 'fr');
	assert.strictEqual(openPage(['en-GB', 'fr']).language, 'en');
	assert.strictEqual(openPage(['pl-PL', 'en']).language, 'pl');
	assert.strictEqual(openPage(['de-DE']).language, 'en');
	assert.strictEqual(openPage([]).language, 'en');
	assert.strictEqual(openPage(['en']).title, 'Immich TV — Sign in');
	assert.strictEqual(openPage(['en']).texts[0], 'Sign in to your TV');
	assert.strictEqual(openPage(['fr']).texts[0], 'Connexion à votre TV');
});

test('the page leaves nothing blank, in either language', function () {
	['en', 'fr', 'pl'].forEach(function (language) {
		var shown = openPage([language]);
		shown.texts.concat(shown.placeholders, shown.title).forEach(function (text) { assert.ok(text, language); });
	});
});

test('the page has words for each error the service sends, in either language', function () {
	var codes = {};
	['server.js', 'immich.js'].forEach(function (file) {
		fs.readFileSync(__dirname + '/lib/' + file, 'utf8').split('\n').forEach(function (line) {
			if (line.indexOf('error: ') === -1) return;
			(line.match(/'[a-z_]+'/g) || []).forEach(function (code) { codes[code.slice(1, -1)] = true; });
		});
	});
	assert.ok(Object.keys(codes).length > 10);
	return Promise.all(['en', 'fr', 'pl'].map(function (language) {
		return openPage([language], {ok: false, error: 'no_such_code'}).send().then(function (fallback) {
			assert.ok(fallback);
			return Promise.all(Object.keys(codes).map(function (code) {
				return openPage([language], {ok: false, error: code, status: 502}).send().then(function (message) {
					assert.ok(message && message !== fallback, language + ' ' + code);
					assert.ok(message.indexOf('{') === -1, message);
				});
			}));
		});
	})).then(function () {
		return openPage(['fr'], {ok: false, error: 'status', status: 502}).send();
	}).then(function (message) {
		assert.strictEqual(message, 'Le serveur Immich a répondu 502');
	});
});

/* ── compat.js ── */

// The path of webOS 4.x's Node, which has no URL class, whatever Node runs this file.
function parseUrlWithoutClass(text) {
	var saved = url.URL;
	url.URL = undefined;
	try {
		return compat.parseUrl(text);
	} finally {
		url.URL = saved;
	}
}

test('parseUrl refuses a malformed authority instead of guessing a host or a port', function () {
	['http://immich.test:abc', 'http://immich.test:2283x', 'http://immich.test:22 83', 'http://immich.test:99999',
		'http://192.168.1.10:2283:2283', 'http://ex ample.com', 'http://192.168.1.10 :2283', 'http://[fd00::1',
		// Node replaces port 0 with the default one: another server.
		'http://immich.test:0', 'https://immich.test:00/photos', 'http://[fd00::1]:0'].forEach(function (text) {
		assert.strictEqual(compat.parseUrl(text), null, text);
		assert.strictEqual(parseUrlWithoutClass(text), null, text);
	});
});

test('without the URL class, no character cuts the host or loses the port', function () {
	for (var code = 0; code < 0x80; code++) {
		var c = String.fromCharCode(code);
		// Those end the host, the port or the credentials in every URL parser.
		if ('/?#\\:@'.indexOf(c) !== -1) continue;
		[c + 'nas.example.com', 'photos' + c + 'old.example.com', 'nas.example.com' + c].forEach(function (host) {
			var u = parseUrlWithoutClass('http://' + host + ':2283/photos');
			if (!u) return;
			assert.strictEqual(u.hostname, host.toLowerCase(), JSON.stringify(host));
			assert.strictEqual(u.port, '2283', JSON.stringify(host));
			assert.strictEqual(u.pathname, '/photos', JSON.stringify(host));
		});
	}
	var label = new Array(64).join('a');
	assert.strictEqual(parseUrlWithoutClass('http://' + label + '.test:2283').hostname, label + '.test');
	assert.strictEqual(parseUrlWithoutClass('http://' + label + 'a.test:2283'), null, 'a label over 63 characters is cut too');
});

test('parseUrl keeps valid servers', function () {
	[
		['http://immich.test', 'immich.test', ''],
		['http://192.168.1.10:2283/photos', '192.168.1.10', '2283'],
		['https://immich_nas:8443', 'immich_nas', '8443'],
		['http://user:pw@immich.test:2283', 'immich.test', '2283'],
		['http://photos.b\u00fccher.test', 'photos.xn--bcher-kva.test', ''],
		['http://nas.local.:2283', 'nas.local.', '2283'],
		['http://immich.test:', 'immich.test', ''],
		['Https://immich.test:8443', 'immich.test', '8443'],
	].forEach(function (c) {
		[compat.parseUrl(c[0]), parseUrlWithoutClass(c[0])].forEach(function (u) {
			assert.strictEqual(u.hostname, c[1], c[0]);
			assert.strictEqual(String(u.port || ''), c[2], c[0]);
		});
	});
	assert.strictEqual(parseUrlWithoutClass('http://[fd00::1]:2283').hostname, 'fd00::1');
});

test('login reaches an IPv6 server', function () {
	var server = http.createServer(function (req, res) {
		res.writeHead(201, {'Content-Type': 'application/json'});
		res.end('{"accessToken":"t"}');
	});
	return new Promise(function (resolve, reject) {
		server.on('error', function (err) { return err.code === 'EADDRNOTAVAIL' ? resolve(null) : reject(err); });
		server.listen(0, '::1', function () { resolve(server.address().port); });
	}).then(function (port) {
		if (port === null) return;
		return immich.postJson('http://[::1]:' + port + '/x', {}).then(function () { server.close(); });
	});
});

/* ── runner ── */

var failed = 0;
function run(index) {
	if (index >= tests.length) {
		console.log(failed === 0 ? '\nAll ' + tests.length + ' tests passed' : '\n' + failed + ' test(s) FAILED');
		process.exit(failed === 0 ? 0 : 1);
	}
	var t = tests[index];
	Promise.resolve()
		.then(function () {
			return t.fn();
		})
		.then(
			function () {
				console.log('  ok  ' + t.name);
				run(index + 1);
			},
			function (err) {
				failed += 1;
				console.error('FAIL  ' + t.name);
				console.error('      ' + (err && err.message));
				run(index + 1);
			}
		);
}
run(0);
