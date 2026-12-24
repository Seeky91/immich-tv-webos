# End-to-end journeys

Plays the app with the keys of a TV remote, in the real Chromium of each webOS generation, against a fake Immich
server. Needs Docker, on Linux.

```bash
npm run pack-p               # the journeys play what is in dist/
npm run e2e                  # every version, about ten minutes
npm run e2e -- 53            # webOS 4 only, two and a half minutes
npm run e2e -- 79 v2 albums  # the journeys with "albums" in their name, against Immich v2
```

| Chromium | webOS | Immich, unless `v2`, `v3` or `v4` is given |
|---|---|---|
| 53 | 4 | v2 |
| 68 | 5 | v3 |
| 79 | 6 | v4 |
| 120 | 10 | v4 |

The output has one line per journey. A failure adds what was expected, the last keys pressed, the focus, the texts on
screen and a screenshot in `build/e2e/`. A journey also fails on an uncaught error in the app, and on a request the
fake server doesn't know.

| Variable | |
|---|---|
| `E2E_DIST` | Another build to play, such as the `dist` of a released package |
| `E2E_PORT` | First of the three ports used (9550): two runs at once need different ones |
| `E2E_DOCKER_ARGS` | Added to `docker run`, such as `--cpuset-cpus 0-3` |

## Files

- `journeys.mjs`: what is played. Start here.
- `library.mjs`: the photos, albums, people and accounts. All invented, and the same at the start of every journey;
  `changes` adds and deletes photos while the app is open, names and hides people, makes a user share their photos with a
  partner, and turns off the service that finds photos from a description.
- `server.mjs`: the fake Immich, in its v2, v3 and v4 dialects, and the web server for the app.
- `remote.mjs`: the keys, and what a journey can expect.
- `probe.mjs`: what is read from the page.
- `browser.mjs`, `run.mjs`: the containers and the command line.

## Writing a journey

- Name things as a viewer would: a text, a role, the photo that has the focus. No class name, no position.
- `goTo` and `choose` follow the boxes on screen, so they survive a new layout, but they only press arrows: a control
  the remote can't reach fails the journey.
- Wait with `expect…`, which polls, never with a delay, except to see that nothing happens.
- `server.delays` and `server.outages` slow down or fail the requests whose address holds a text.
- A new request needs a route in `server.mjs`, with the permission an API key needs for it. Like a real server, it
  answers 403 to a key that lacks it: the app has to cope, since the keys already in use won't have it.

## Not covered

Phone sign-in (it needs the TV's service), the pointer, frame rates, what the app does by itself every two minutes, and
what only a TV has: its virtual keyboard, its video plane, its exit prompt, its standby (`leaveAndComeBack` only tells
the page that it was hidden).
