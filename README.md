![Durance Logo](https://github.com/SkyWa7ch3r/durance/blob/main/apps/client/public/icon-192.png?raw=true)
# Durance

A self-hosted live quiz for a room of people. One host runs it from a control panel, the questions show on a projector, and everyone else plays on their phone or laptop.

## Why "Durance"?

In the Halo universe, a _Durance_ is a Forerunner device that holds the essence of a person (their memories and personality) after they die, so that what they knew outlasts them. This project is a small, friendlier version of the idea: a quiz is a body of knowledge, preserved in one place and brought out to test a room full of people.

The name is a nod to Halo. Halo is a trademark of Microsoft, and this project is unofficial and not affiliated with or endorsed by it.

## Features

- **Question types:** single choice, multiple choice and typed answers. A two-option choice reading "True" and "False" is shown as two big tiles.
- **Media prompts:** audio (with a waveform player), video, images and YouTube links, played on the projector.
- **Rounds:** questions are grouped into categories, each with a title card, and a standings screen between rounds. The last two rounds skip the standings, to keep the final leaderboard a surprise.
- **Layouts:** each question points at a layout, with one arrangement for the projector and one for players, built by dragging and resizing boxes.
- **Live control:** the host sees who has answered what, locks early, accepts typed-answer variants on the fly (and can undo it), adjusts scores, and renames players.
- **Resilient:** the timer runs on the server. Phones can lock their screens or refresh and rejoin where they were, and a server restart mid-question re-arms the timer.
- **One host:** sign-in for the host only, created through a one-time setup code printed by the server.

## Screens

| Address               | Who uses it                                                                               |
| --------------------- | ----------------------------------------------------------------------------------------- |
| `/host`               | The host: dashboard, quizzes, sessions, layouts, media (needs sign-in)                    |
| `/host/sessions/<id>` | The control panel for a running session                                                   |
| `/screen/<id>`        | The projector. Open it on the display and click the page once so the browser allows sound |
| `/play/<id>`          | Players. The projector's lobby shows a QR code that opens this                            |
| `/login`, `/setup`    | Host sign-in, and the one-off first-run account creation                                  |

## Stack

React, Vite, TanStack Router, Tailwind v4 · Hono, oRPC, Socket.IO · Prisma 7 with SQLite (WAL) · Better Auth · dnd-kit, react-resizable-panels · Vitest · pnpm workspaces.

## Repository layout

```
apps/client        the React app (Vite)
apps/server        a thin Hono host: mounts the API, auth, media files and the built client
packages/api       oRPC procedures and all game logic (state machine, timers, grading)
packages/db        Prisma schema, the generated client and Zod schemas, and the auth setup
packages/realtime  Socket.IO: pushes each audience its own view of the session
packages/tsconfig  shared TypeScript settings
```

The boundaries are deliberate. `api` holds no HTTP framework code, `apps/server` never touches the database directly, and the answer key is never sent to players or the projector before a reveal.

## Development

You need Node 24 and [pnpm](https://pnpm.io).

**1. Install**

```sh
pnpm install
```

**2. Configure.** Create `apps/server/.env`:

```sh
DATABASE_URL="file:../../data/quiz.db"
MEDIA_DIR="../../data/media"
BETTER_AUTH_SECRET="<a long random value>"
ALLOWED_HOSTS="http://localhost:5173,http://localhost:11111"
```

Generate the secret with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. See the [configuration table](#configuration) for what each one does.

**3. Generate the code and create the database**

```sh
mkdir -p data/media
pnpm --filter @durance/db exec prisma generate
env DATABASE_URL="file:$PWD/data/quiz.db" pnpm --filter @durance/db exec prisma migrate dev
```

`prisma generate` also writes the Zod schemas in `packages/db`, so run it again after any schema change. The Prisma commands take an absolute `DATABASE_URL`, because a relative path resolves differently from `packages/db` than from the server.

**4. Run**

```sh
pnpm dev
```

The client is on <http://localhost:5173> and the server on port 11111. The client proxies the API, auth, media and live connection to the server, so only use the client's address.

On the first start there is no host account yet, so the server prints a one-time **setup code** in its terminal. Open the app, follow the redirect to `/setup`, enter the code, and create the account. After that, `/setup` is closed for good.

**Useful commands**

```sh
pnpm check        # type-check every package
pnpm -r test      # run the tests
```

To try it with real phones during development, add your machine's address (for example `http://192.168.1.20:5173`) to `ALLOWED_HOSTS`, restart the server, and open the app from that address.

## Self-hosting

Durance runs as one container serving everything on port **11111**: the API, the built client, media files and the live connection. Vite's dev server is not part of production.

**1. Build and run**

```sh
docker build -t durance .
docker run -d --name durance --restart unless-stopped \
  -p 11111:11111 \
  -v durance-data:/data \
  -e BETTER_AUTH_SECRET=<a long random value> \
  -e ALLOWED_HOSTS=https://quiz.example.com \
  durance
```

Or with Compose:

```yaml
services:
  durance:
    build: .
    ports:
      - "11111:11111"
    environment:
      BETTER_AUTH_SECRET: "<a long random value>"
      ALLOWED_HOSTS: "https://quiz.example.com"
    volumes:
      - durance-data:/data
    restart: unless-stopped

volumes:
  durance-data:
```

On start, the container applies any new database migrations and then launches the server.

**2. Create the host account.** On the first start, the setup code is in the container's log:

```sh
docker logs durance
```

Open your address, follow the redirect to `/setup`, and enter it.

**3. Put it behind HTTPS.** Phones need a real address, and the host's sign-in cookie is only marked secure over HTTPS. Use any reverse proxy or tunnel. It needs to:

- send traffic to port 11111;
- pass WebSocket upgrades through (the live connection), and not close idle connections quickly;
- allow request bodies of at least 110 MB, since media uploads are limited to 100 MB per file.

For nginx, that means `client_max_body_size 110m;` and the usual `Upgrade` and `Connection` headers. If you use a CDN or tunnel, check its own request-size limit as well.

**4. Check the addresses.** `ALLOWED_HOSTS` must contain the exact address people use, including `https://`. If sign-in loops or the app says the host isn't allowed, that's the cause. In the control panel, check "Address players will use" shows your public address before you project the QR code.

### Configuration

| Variable             | Meaning                                                                                        |
| -------------------- | ---------------------------------------------------------------------------------------------- |
| `DATABASE_URL`       | SQLite file. Set to `file:/data/quiz.db` inside the container                                  |
| `MEDIA_DIR`          | Where uploaded media is stored. Set to `/data/media` inside the container                      |
| `BETTER_AUTH_SECRET` | Signs the host's session cookie. Set it once and keep it, since changing it signs the host out |
| `ALLOWED_HOSTS`      | Comma-separated list of the addresses people open the app from, including the scheme           |
| `PORT`               | Port the server listens on, default `11111`                                                    |
| `NODE_ENV`           | Set to `production` to serve the built client. The Docker image already sets it                |
| `CLIENT_DIR`         | Optional. Where the built client is, default `../client/dist`                                  |

### Data and backups

Everything the app stores lives in `/data`: the database (`quiz.db`, plus `-wal` and `-shm` files) and the `media/` folder. Back it up by stopping the container, or by running `sqlite3 quiz.db "PRAGMA wal_checkpoint(TRUNCATE);"` first, and then copying the whole folder.

If you lose the host password, delete the rows in the `AuthUser` table and restart. A new setup code is printed.

## Running a quiz

1. In **Media**, upload clips or add YouTube links. In **Layouts**, build the arrangements you want.
2. In **Quizzes**, create a quiz, add categories (rounds), and add questions, dragging them into order.
3. Press **Start session** on the quiz. The control panel opens, with a QR code and the join address.
4. Open **Projector screen** on the display and click it once.
5. When players have joined, press **Start quiz**, then follow the single button the panel offers at each stage: start round, start timer, lock answers, reveal, next question, and finally finish.

## Security notes

- Everything under `/host`, and every API call that changes content or controls a session, needs the host's sign-in. Players can only look up a session, join, rejoin and submit an answer.
- Only the first account can be created, and only with the setup code printed by the server.
- Media files are served from unguessable hash-named addresses without sign-in, because the projector needs them.
- There is no sign-in rate limiting beyond what your proxy provides.
- Media you upload may be copyrighted. Don't commit it to a repository.

## Known limitations

- One host and one server process. Timers are held in memory, so don't run two copies.
- Team play isn't implemented.
- Uploads are buffered in memory, with a 100 MB limit per file.
- The event name shown on the projector and player screens is a constant in the client code (`EVENT_LABEL`), not a setting.
- The projector has only been tried on Linux, and iOS or Safari playback is untested.
- Not built yet: animated rank changes on the leaderboard, and descriptions on round title cards.

## Licence

Durance is open source under the [MIT licence](LICENSE).
