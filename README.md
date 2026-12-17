# Nest Photos Backend

![NestJS](https://img.shields.io/badge/NestJS-11-E0234E?logo=nestjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-4-010101?logo=socketdotio)
![License](https://img.shields.io/badge/license-UNLICENSED-lightgrey)

REST + WebSocket API for a photo-sharing app: users publish photos, like, bookmark and comment on them, and chat in direct or group conversations with live presence. Built with NestJS and TypeORM on PostgreSQL. The paired frontend is a Next.js app (see [Frontend integration](#frontend-integration)).

<!-- TODO: add a hero screenshot or GIF of the app -->
<!-- ![App overview](docs/screenshots/overview.png) -->

## Table of contents

- [Key features](#key-features)
- [Technology stack](#technology-stack)
- [Architecture](#architecture)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Scripts](#scripts)
- [Real-time chat](#real-time-chat)
- [Deployment (Railway)](#deployment-railway)
- [Frontend integration](#frontend-integration)
- [Project structure](#project-structure)
- [Contributing](#contributing)

## Key features

- **Auth and roles**: login with email and password, JWT access tokens (1 hour), roles `USER`, `ADMIN` and `BOT`, an optional-auth guard for public endpoints.
- **Photos**: create, publish, edit and soft-delete photos. Public, feed and per-user listings with like count, "liked" and "saved" flags.
- **Social**: comments (soft delete, admin restore and hard delete), likes and bookmarks.
- **Messaging**: direct and group conversations, replies, photo attachments, message editing and deletion, cursor-paged history, participant roles.
- **Real-time**: socket.io gateway for new, edited and deleted messages, participant changes and online/offline presence.
- **Safety and docs**: Helmet, rate limiting on message sending, global validation (unknown fields rejected), Swagger UI.

<!-- TODO: add screenshot of the Swagger UI -->
<!-- ![Swagger UI](docs/screenshots/swagger.png) -->

## Technology stack

| Area | Tools |
|---|---|
| Framework | NestJS 11, Express |
| Language | TypeScript 5 |
| Database | PostgreSQL 17, TypeORM 0.3 (migrations in `src/migrations`) |
| Auth | Passport (local + JWT), bcrypt |
| Real-time | socket.io 4 via `@nestjs/websockets` |
| Validation / docs | class-validator, class-transformer, `@nestjs/swagger` |
| Tooling | pnpm, Docker, ESLint, Prettier, Jest |

## Architecture

Feature modules under `src/`, each following **Controller → Service → TypeORM repository → Entity**.

```
AppModule
├── ConfigModule (global)
├── DatabaseModule        TypeORM + entities
├── AuthModule            local and JWT strategies, guards
├── UsersModule
├── PhotosModule          imports Likes + Bookmarks
├── CommentsModule
├── LikesModule
├── BookmarksModule
├── ConversationsModule   direct and group conversations, participants
├── MessagesModule        messages (REST) → emits through the gateway
└── ChatModule            socket.io gateway (/chat)
```

```
User ─┬─< Photo ─< Comment
      ├─< Like / Bookmark  (unique per user + photo)
      └─< ConversationParties >─ Conversation ─< Message
```

Most entities use soft delete. Response DTOs use `class-transformer` (`@Expose`) so fields such as passwords are never returned. The full endpoint reference is in [CLAUDE.md](CLAUDE.md), and the live version is the Swagger UI.

## Getting started

### Prerequisites

- Node.js 22+
- [pnpm](https://pnpm.io/) (`corepack enable`)
- Docker (for the local database)

### Setup

```bash
pnpm install
# create a .env file, see the variables table below
docker compose up -d postgres
pnpm start:dev           # http://localhost:3000, hot reload
```

- The compose Postgres takes its user, password and database name from your `.env` and is published on host port **5433** (so it never clashes with a native Postgres on 5432). Set `DB_PORT=5433` in `.env` when running the app on your machine.
- With `DB_SYNC=true` the schema is created automatically on first start. Use migrations (below) for anything beyond local development.
- Seed sample users and data: `pnpm seed`.
- API docs: <http://localhost:3000/api> (Swagger UI).

### Run everything in Docker

```bash
docker compose up -d --build   # Postgres + app with hot reload on :3000
```

### Using an external database (e.g. Neon)

Set `DB_SSL=true` and point the `DB_*` variables at it. Use `ENV_FILE=.env.neon` to run the TypeORM CLI against a different env file.

## Environment variables

| Variable | Example | Notes |
|---|---|---|
| `PORT` | `3000` | Railway injects this automatically |
| `NODE_ENV` | `development` | `production` on Railway |
| `DB_HOST` | `localhost` | |
| `DB_PORT` | `5433` | host port of the compose Postgres |
| `DB_USERNAME` / `DB_PASSWORD` / `DB_NAME` | `postgres` / `...` / `photos_db` | also used to initialise the compose Postgres |
| `DB_SYNC` | `true` | auto-sync schema; set `false` in production |
| `DB_SSL` | `false` | `true` only for external DBs that require SSL |
| `JWT_SECRET` | `<long random string>` | |
| `FRONTEND_URL` | `http://localhost:4000` | extra allowed origin for CORS and sockets |

## Scripts

| Command | What it does |
|---|---|
| `pnpm start:dev` | run with hot reload |
| `pnpm build` / `pnpm start:prod` | compile to `dist/` and run `node dist/main` |
| `pnpm seed` | seed sample data |
| `pnpm migration:generate` / `migration:run` / `migration:revert` | TypeORM migrations (`src/database/data-source.ts`) |
| `pnpm lint` / `pnpm format` | ESLint (with fix) and Prettier |
| `pnpm test` / `test:e2e` / `test:cov` | Jest |

## Real-time chat

Messages are created over REST (`POST /conversations/:id/messages`) and broadcast over socket.io to everyone in the conversation room.

```ts
import { io } from 'socket.io-client';

const socket = io('http://localhost:3000/chat', { auth: { token: jwt } });
socket.on('message.created', (message) => { /* ... */ });
```

- **Namespace:** `/chat`. You join a room for each of your conversations on connect.
- **Events from server:** `message.created`, `message.updated`, `message.deleted`, `conversation.updated`, `conversation.participant_added` / `_removed` / `_left` / `_role_changed`, `user.online`, `user.offline`, `presence:snapshot`.
- **Events to server:** `conversation:join`, `conversation:leave`, `presence:query`, `presence:contacts`.
- Presence is kept in memory, so run a single instance (or add a socket.io Redis adapter before scaling out).

<!-- TODO: add screenshot or GIF of two users chatting -->
<!-- ![Chat](docs/screenshots/chat.gif) -->

## Deployment (Railway)

1. Create a Railway project from this repo (the `Dockerfile` is used) and add the **PostgreSQL** plugin.
2. Set variables on the app service:

   ```
   NODE_ENV=production
   DB_HOST=${{Postgres.PGHOST}}
   DB_PORT=${{Postgres.PGPORT}}
   DB_USERNAME=${{Postgres.PGUSER}}
   DB_PASSWORD=${{Postgres.PGPASSWORD}}
   DB_NAME=${{Postgres.PGDATABASE}}
   DB_SSL=false
   DB_SYNC=true            # first deploy only, then set to false
   JWT_SECRET=<long random string>
   FRONTEND_URL=https://<your-frontend>.vercel.app
   ```

3. Generate a public domain under **Settings → Networking**, and check `GET /` and `/api`.

Do not set `PORT`; Railway provides it and the app binds to `0.0.0.0`.

## Frontend integration

- The frontend is a Next.js app (default `http://localhost:4000`, deployed on Vercel).
- Point its API base URL at this backend (`http://localhost:3000` locally, the Railway domain in production).
- Add the frontend origin to `FRONTEND_URL`. Allowed origins live in `src/main.ts` (REST) and `src/gateway/chat.gateway.ts` (sockets).
- Auth is a Bearer token in the `Authorization` header. `GET /auth/profile` returns only the JWT payload, so use `GET /users/me` for the full profile.

## Project structure

```
src/
├── auth/            login, JWT, guards, strategies
├── users/           users, roles, profiles
├── photos/          photos and feeds
├── comments/ likes/ bookmarks/
├── conversations/   conversations and participants
├── messages/        messages, system events
├── gateway/         socket.io chat gateway and presence
├── common/          decorators, guards, enums
├── database/        TypeORM config and CLI data source
├── migrations/      TypeORM migrations
└── main.ts          bootstrap (CORS, Helmet, validation, Swagger)
scripts/seed.ts      sample data
test/                e2e tests
```

## Contributing

1. Branch from `master` and keep changes focused.
2. Follow the module pattern above, and use DTOs with `class-validator` for all input.
3. Run `pnpm lint`, `pnpm build` and the tests before opening a pull request.
4. Use [Conventional Commits](https://www.conventionalcommits.org/) style messages (`feat:`, `fix:`, `chore:`).

## License

Unlicensed, private project.
