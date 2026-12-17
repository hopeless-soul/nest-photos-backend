# Nest Photos Backend

A REST and WebSocket API for a photo-sharing app, built with NestJS, TypeORM and PostgreSQL.

Users can publish photos, like, bookmark and comment on them, and chat in direct or group conversations with live online status. The paired frontend is a Next.js app.

<!-- TODO: add a screenshot or GIF of the app -->
<!-- ![App overview](docs/screenshots/overview.png) -->

## Features

- **Authentication:** email and password login, JWT access tokens (1 hour), and the roles USER, ADMIN and BOT.
- **Photos:** create, edit, publish and soft-delete photos. Public, feed and per-user listings include like count, liked and saved flags.
- **Comments, likes and bookmarks:** comments support soft delete, admin restore and hard delete.
- **Messaging:** direct and group conversations, replies, photo attachments, message edit and delete, paged history, and participant roles.
- **Real time:** a socket.io gateway pushes new, edited and deleted messages, participant changes and online status.
- **Safety:** Helmet security headers, request validation that rejects unknown fields, and rate limiting.
- **API docs:** Swagger UI at `/api`.

<!-- TODO: add a screenshot of the Swagger UI -->
<!-- ![Swagger UI](docs/screenshots/swagger.png) -->

## Technology

| Area | Tools |
|---|---|
| Framework | NestJS 11 on Express |
| Language | TypeScript 5 |
| Database | PostgreSQL 17 with TypeORM 0.3 |
| Authentication | Passport (local and JWT), bcrypt |
| Real time | socket.io 4 |
| Validation and docs | class-validator, class-transformer, Swagger |
| Tooling | pnpm, Docker, ESLint, Prettier, Jest |

## Getting started

### Requirements

- Node.js 22 or newer
- pnpm (run `corepack enable` to get it)
- Docker, for the local database

### Run locally

1. Install dependencies:

   ```bash
   pnpm install
   ```

2. Create a `.env` file in the project root. See [Environment variables](#environment-variables) for the values.

3. Start the database:

   ```bash
   docker compose up -d postgres
   ```

4. Start the API with hot reload:

   ```bash
   pnpm start:dev
   ```

The API runs at http://localhost:3000 and the Swagger UI at http://localhost:3000/api.

Notes:

- The Docker Postgres reads its user, password and database name from your `.env`.
- It is published on host port 5433, so it does not clash with a Postgres installed on your machine. Set `DB_PORT=5433` in `.env`.
- With `DB_SYNC=true`, the tables are created automatically on startup.
- To add sample data, run `pnpm seed`.

### Run everything in Docker

This starts both Postgres and the API with hot reload:

```bash
docker compose up -d --build
```

### Use an external database

For a hosted database such as Neon, set `DB_SSL=true` and point the `DB_*` variables at it.

To run the TypeORM CLI against a different env file, set `ENV_FILE`, for example `ENV_FILE=.env.neon`.

## Environment variables

| Variable | Example | Description |
|---|---|---|
| `PORT` | `3000` | Port the API listens on. Railway sets this for you. |
| `NODE_ENV` | `development` | Use `production` when deployed. |
| `DB_HOST` | `localhost` | Database host. |
| `DB_PORT` | `5433` | Database port. |
| `DB_USERNAME` | `postgres` | Database user. |
| `DB_PASSWORD` | | Database password. |
| `DB_NAME` | `photos_db` | Database name. |
| `DB_SYNC` | `true` | Create and update tables automatically. Set to `false` in production. |
| `DB_SSL` | `false` | Set to `true` only for databases that require SSL. |
| `JWT_SECRET` | | Secret used to sign tokens. Use a long random string. |
| `FRONTEND_URL` | `http://localhost:4000` | Extra origin allowed by CORS and sockets. |

## Scripts

| Command | Description |
|---|---|
| `pnpm start:dev` | Run with hot reload. |
| `pnpm build` | Compile to `dist/`. |
| `pnpm start:prod` | Run the compiled build. |
| `pnpm seed` | Insert sample data. |
| `pnpm migration:generate` | Generate a TypeORM migration. |
| `pnpm migration:run` | Apply migrations. |
| `pnpm migration:revert` | Revert the last migration. |
| `pnpm lint` | Run ESLint and fix issues. |
| `pnpm format` | Format code with Prettier. |
| `pnpm test` | Run unit tests. |
| `pnpm test:e2e` | Run end-to-end tests. |

## How it is organized

The code is split into feature modules under `src/`. Each module follows the same flow: controller, service, repository, entity.

| Module | Purpose |
|---|---|
| `auth` | Login, JWT strategy and guards |
| `users` | Accounts, roles and profiles |
| `photos` | Photos and feeds |
| `comments` | Photo comments |
| `likes` | Photo likes |
| `bookmarks` | Saved photos |
| `conversations` | Direct and group conversations and their participants |
| `messages` | Messages inside a conversation |
| `gateway` | socket.io chat gateway and online status |
| `common` | Shared decorators, guards and enums |
| `database` | TypeORM configuration |
| `migrations` | Database migrations |

How the data relates:

- A user has many photos, and a photo has many comments.
- A user can like or bookmark a photo once.
- A conversation has many participants and many messages.

Most records use soft delete. Responses use DTOs, so sensitive fields such as passwords are never returned.

The full list of endpoints is in the Swagger UI. [CLAUDE.md](CLAUDE.md) has a written API reference.

## Real-time chat

Messages are sent over REST with `POST /conversations/:id/messages`. The server then broadcasts them over socket.io to everyone in that conversation.

Connect to the `/chat` namespace with your JWT:

```ts
import { io } from 'socket.io-client';

const socket = io('http://localhost:3000/chat', { auth: { token: jwt } });

socket.on('message.created', (message) => {
  console.log(message);
});
```

On connect, you automatically join a room for each of your conversations.

Events sent by the server:

- `message.created`
- `message.updated`
- `message.deleted`
- `conversation.updated`
- `conversation.participant_added`
- `conversation.participant_removed`
- `conversation.participant_left`
- `conversation.participant_role_changed`
- `user.online`
- `user.offline`
- `presence:snapshot`

Events sent by the client:

- `conversation:join`
- `conversation:leave`
- `presence:query`
- `presence:contacts`

Online status is stored in memory, so run a single instance. To scale to several instances, add a socket.io Redis adapter first.

<!-- TODO: add a screenshot or GIF of two users chatting -->
<!-- ![Chat](docs/screenshots/chat.gif) -->

## Deploy to Railway

1. Create a Railway project from this repository. It builds with the `Dockerfile`.
2. Add the PostgreSQL plugin to the project.
3. Add these variables to the API service:

   ```
   NODE_ENV=production
   DB_HOST=${{Postgres.PGHOST}}
   DB_PORT=${{Postgres.PGPORT}}
   DB_USERNAME=${{Postgres.PGUSER}}
   DB_PASSWORD=${{Postgres.PGPASSWORD}}
   DB_NAME=${{Postgres.PGDATABASE}}
   DB_SSL=false
   DB_SYNC=true
   JWT_SECRET=<a long random string>
   FRONTEND_URL=https://<your-frontend>.vercel.app
   ```

4. After the first successful deploy, change `DB_SYNC` to `false`.
5. Under Settings, Networking, generate a public domain.
6. Open the domain, then `/` and `/api`, to check that it works.

Do not set `PORT`. Railway provides it.

## Connect the frontend

- Set the frontend's API base URL to this backend: `http://localhost:3000` locally, or your Railway domain in production.
- Set `FRONTEND_URL` to the frontend's exact origin, with no trailing slash.
- Send the token in the `Authorization: Bearer <token>` header.
- `GET /auth/profile` returns only the token contents. Use `GET /users/me` for the full profile.

Allowed origins are defined in `src/main.ts` for REST and in `src/gateway/chat.gateway.ts` for sockets.

## Contributing

1. Branch from `master` and keep changes focused.
2. Follow the existing module structure and validate all input with DTOs.
3. Run `pnpm lint` and `pnpm build` before opening a pull request.
4. Write commit messages in the Conventional Commits style, for example `feat: add message search`.

## License

This is a private project and is not licensed for reuse.
