'use strict';
/* eslint-disable no-var -- runs on webOS 4.x's Node 0.12.2 (see lib/pairing.js) */

// webOS 4.x runs JS services on Node 0.12.2, which has no WHATWG URL class. Newer
// runtimes keep using it: url.parse() is deprecated there.

var url = require('url');

// The only labels url.parse() takes whole, where a character of another alphabet counts for one.
var HOST_LABEL = /^(?:[a-z0-9+_-]|[^\s\u0000-\u007f]){0,63}$/i;

function isHostKeptWhole(host) {
	return /^\[[0-9a-f:.]+\]$/i.test(host) || host.split('.').every(function (label) {
		return HOST_LABEL.test(label);
	});
}

// Same fields as a URL instance, or null where `new URL()` would throw, and for port 0: http.request()
// takes it for the default port, which would send the credentials to another server.
function parseUrl(text) {
	if (typeof url.URL === 'function') {
		try {
			var whole = new url.URL(text);
			return whole.port === '0' ? null : whole;
		} catch (e) {
			return null;
		}
	}
	// url.parse() never rejects: it cuts the host at the first character it dislikes and drops a
	// malformed port, which would send the credentials to another host or port.
	var authority = /^[a-z][a-z0-9+.-]*:\/\/([^\/?#\\]*)/i.exec(String(text));
	var hostAndPort = authority && /^(?:.*@)?(\[.*\]|[^:]+)(?::(\d*))?$/.exec(authority[1]);
	if (!hostAndPort || !isHostKeptWhole(hostAndPort[1])) return null;
	if (hostAndPort[2] && (Number(hostAndPort[2]) === 0 || Number(hostAndPort[2]) > 65535)) return null;
	var parsed = url.parse(String(text));
	if (!parsed.protocol || !parsed.hostname) return null;
	return {
		protocol: parsed.protocol,
		hostname: parsed.hostname,
		port: parsed.port || '',
		pathname: parsed.pathname || '/',
		search: parsed.search || ''
	};
}

module.exports = {parseUrl: parseUrl};
