# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

> **Frontend agent note:** This backend runs at `http://localhost:3000` in dev and is deployed to Railway in production. The paired frontend is a Next.js 16 (App Router) app at `http://localhost:4000`. All frontend integration notes are marked **[Frontend]**.

---

## Commands

```bash
# Development
npm run start:dev       # Start with hot reload (port 3000)
npm run build           # Build for production
npm run start:prod      # Run production build

# Testing
npm run test            # Run unit tests
npm run test:watch      # Run tests in watch mode
npm run test:e2e        # Run e2e tests
npm run test:cov        # Run with coverage

# Code Quality
npm run lint            # ESLint with auto-fix
npm run format          # Prettier format

# Database
npm run seed            # Seed database via scripts/seed.ts
```

To run a single test file:
```bash
npx jest src/users/users.service.spec.ts
```

---

## Environment Setup

Requires a `.env` file with:
```
PORT=3000
NODE_ENV=development
DB_HOST=localhost
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=password
DB_NAME=nestdb
DB_SYNC=true
JWT_SECRET=<secret>
FRONTEND_URL=               # optional, added as extra CORS origin
DB_SSL=false                # set true only for external DBs that require SSL (e.g. Neon)
```

**Run locally:** `pnpm start:dev` with a local Postgres and `.env`, or `docker compose up` (Postgres + app with hot reload). To use Neon locally, set `DB_SSL=true` (already in `.env.neon`) and run with `ENV_FILE=.env.neon`.

`DB_SYNC=true` auto-syncs schema on startup — set to `false` in production.

---

## Architecture

Feature-based modules under `src/`: `auth`, `users`, `photos`, `comments`, `likes`, `bookmarks`, `database`.

Each feature follows: **Controller → Service → TypeORM Repository → Entity**

```
AppModule
├── ConfigModule (global)
├── DatabaseModule         ← TypeORM + all entities
├── AuthModule             ← LocalStrategy, JwtStrategy, guards
├── UsersModule            ← exported UsersService
├── PhotosModule           ← imports LikesModule, BookmarksModule
├── CommentsModule
├── LikesModule            ← exported LikesService
└── BookmarksModule        ← imports LikesModule; registers Photo entity directly
                             (avoids circular dep with PhotosModule)
```

---

## Authentication & Authorization

### Login Flow
```
POST /auth/login  (AuthGuard('local'))
  → LocalStrategy validates email + bcrypt password
  → Returns { access_token: string }   ← JWT, 1-hour expiry
```

JWT payload: `{ sub: number, email, username, roles, iat, exp }`

**[Frontend]** Token stored in Zustand store (`src/store/auth.store.ts`) and persisted to `localStorage` under key `"auth"`. Axios instance at `src/lib/api/axios.ts` attaches it as `Authorization: Bearer <token>` on every request and redirects to `/login` on 401.

### Guards

| Guard | Usage | Behavior |
|-------|-------|----------|
| `AuthGuard('jwt')` | `@UseGuards(AuthGuard('jwt'))` | Throws 401 if token missing or invalid |
| `AuthGuard('local')` | Login endpoint only | Validates email+password |
| `RolesGuard` | Paired with `@Roles(Role.ADMIN)` | Throws 403 if user lacks role |
| `OptionalJwtGuard` | Public endpoints that benefit from user context | Sets `req.user` if token present; null if absent; 401 only if token is malformed |

### Roles
`Role.USER` (default) | `Role.ADMIN` | `Role.BOT`

`@CurrentUser()` decorator extracts `req.user` → `{ userId, email, username, roles }`.

> **Gotcha:** `GET /auth/profile` returns only the JWT payload fields (`userId`, `email`, `username`, `roles`) — **not** a full DB user object. Use `GET /users/me` for the full profile.

---

## API Reference

### Auth — `/auth`

| Method | Path | Guard | Request Body | Response |
|--------|------|-------|-------------|----------|
| POST | `/auth/login` | local | `{ email, password }` | `{ access_token: string }` |
| GET | `/auth/profile` | jwt | — | `{ userId, email, username, roles }` |

---

### Users — `/users`

| Method | Path | Guard | Roles | Notes |
|--------|------|-------|-------|-------|
| POST | `/users` | OptionalJwtGuard | — | Register new user. Non-admins cannot assign roles. |
| GET | `/users/me` | jwt | — | Full DB profile of current user |
| PATCH | `/users/me` | jwt | — | Update own profile |
| GET | `/users/public/:username` | none | — | Public profile by username |
| GET | `/users` | jwt | ADMIN | List/filter all users |
| GET | `/users/:id` | jwt | ADMIN | Get user by ID |
| PATCH | `/users/:id` | jwt | ADMIN | Update any user |
| DELETE | `/users/:id` | jwt | ADMIN | Soft delete user |

**CreateUserDto:**
```typescript
{ email: string, username: string, password: string, roles?: Role[] }
// roles only honored if requester is ADMIN
```

**QueryUserDto (GET /users):**
```typescript
{ id?, email?, username?, from?, to?, role? }
// email/username: case-insensitive partial match
// from/to: ISO date strings filtering createdAt
// role: array-contains check
```

**UserResponseDto:**
```typescript
{ id, email, username, roles, isActive, createdAt }
// password never returned
```

---

### Photos — `/photos`

| Method | Path | Guard | Roles | Notes |
|--------|------|-------|-------|-------|
| GET | `/photos/public` | none | — | 2 most recent published photos |
| GET | `/photos/public/user/:username` | none | — | Published photos by username |
| GET | `/photos/feed` | jwt | — | All published photos |
| GET | `/photos` | jwt | ADMIN or USER | Admins see all; users see only their own |
| POST | `/photos` | jwt | — | Create photo (author from JWT) |
| GET | `/photos/stats/daily` | jwt | ADMIN | Photo creation count last 10 days |
| GET | `/photos/deleted` | jwt | ADMIN | Soft-deleted photos |
| GET | `/photos/:id` | jwt | — | Own photo; admins see any |
| PATCH | `/photos/:id` | jwt | — | Author or admin |
| DELETE | `/photos/:id` | jwt | ADMIN | Soft delete |

**CreatePhotoDto:**
```typescript
{ title: string (max 500), description: string, url: string (valid URL), isPublished: boolean }
```

**QueryPhotoDto (GET /photos):**
```typescript
{ published?, authorId?, id?, authorEmail?, authorUsername?, from?, to? }
// published: send string 'true'/'false' — transformed to boolean server-side
```

**PhotoResponseDto:**
```typescript
{
  id, title, description, url, isPublished, createdAt,
  likeCount: number,       // computed — separate query per photo (N+1 known issue)
  hasLiked: boolean,       // user-specific
  isSaved: boolean,        // user-specific
  author: { id, username, email },
  comments: CommentResponseDto[]
}
```

> **Gotcha (N+1):** `likeCount`, `hasLiked`, `isSaved` are computed with separate DB queries per photo in `enrichPhotos()`. Fine for small lists; avoid rendering large unfiltered photo lists without pagination.

---

### Comments — `/comments`

| Method | Path | Guard | Roles | Notes |
|--------|------|-------|-------|-------|
| POST | `/comments` | jwt | — | Add comment |
| GET | `/comments/photo/:photoId` | none | — | All non-deleted comments for a photo |
| GET | `/comments/:id` | jwt | — | Single comment |
| PATCH | `/comments/:id` | jwt | — | Author only |
| DELETE | `/comments/:id` | jwt | — | Author or admin (soft delete) |
| PATCH | `/comments/:id/restore` | jwt | ADMIN | Restore soft-deleted |
| DELETE | `/comments/:id/hard` | jwt | ADMIN | Permanent delete |

**CreateCommentDto:** `{ photoId: number, body: string (1–500 chars) }`

**CommentResponseDto:** `{ id, body, authorId, createdAt }`

> Comments are **eager-loaded** inside `PhotoResponseDto.comments`. `GET /comments/photo/:photoId` is for standalone comment lists.

---

### Likes — `/likes`

| Method | Path | Guard | Notes |
|--------|------|-------|-------|
| POST | `/likes/photo/:photoId` | jwt | 409 if already liked |
| DELETE | `/likes/photo/:photoId` | jwt | 404 if not liked |
| GET | `/likes/photo/:photoId` | none | Public like count |

**Response:** `{ likeCount: number }`

---

### Bookmarks — `/users/me/bookmarks`

| Method | Path | Guard | Notes |
|--------|------|-------|-------|
| GET | `/users/me/bookmarks/photo` | jwt | User's saved photos (enriched PhotoResponseDto) |
| POST | `/users/me/bookmarks/photo/:photoId` | jwt | 409 if already saved |
| DELETE | `/users/me/bookmarks/photo/:photoId` | jwt | 404 if not saved; 204 response |

---

### Root

| Method | Path | Guard | Response |
|--------|------|-------|----------|
| GET | `/` | none | `"Hello World!"` |

---

## Entities & Relationships

```
User ──(1:M)──> Photo ──(1:M)──> Comment
  └──(1:M)──> Like
  └──(1:M)──> Bookmark
```

All entities except `Bookmark` use **soft delete** (`@DeleteDateColumn()`). `Bookmark` is hard-deleted.

`User` and `Photo` have `@VersionColumn()` for optimistic locking.

**User:** `id, email (unique), username (unique), password (bcrypt, never selected), roles[], isActive, createdAt, updatedAt, deletedAt, version`

**Photo:** `id, title, description, url, isPublished, author_id (FK→User), createdAt, updatedAt, deletedAt, version`

**Comment:** `id, body, photoId (FK→Photo), authorId (FK→User), createdAt, updatedAt, deletedAt`

**Like:** `id, userId (FK→User), photoId (FK→Photo), createdAt` — unique on `(userId, photoId)`

**Bookmark:** `id, userId (FK→User), photoId (FK→Photo), createdAt` — unique on `(userId, photoId)`

---

## Response Serialization

- Response DTOs use `class-transformer` (`@Expose`, `@Exclude`)
- Services call `plainToInstance(ResponseDto, entity, { excludeExtraneousValues: true })`
- Global `ValidationPipe`: `whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`
- Sending unknown fields → 400 Bad Request

---

## CORS

```
Allowed origins: http://localhost:3001, https://nest-photos-frontend.vercel.app, process.env.FRONTEND_URL
Allowed methods: GET, POST, PATCH, PUT, DELETE, OPTIONS
Allowed headers: Content-Type, Authorization
Credentials: true
```

> **[Frontend]** CORS allows `localhost:3001` — if the frontend runs on `4000`, add it to `FRONTEND_URL` in `.env` or update the hardcoded origins in `main.ts`.

---

## Deployment

- Deployed on **Railway** as a long-running Node process (`node dist/main.js`, see `Dockerfile`)
- `src/main.ts` always calls `app.listen(process.env.PORT ?? 3000, '0.0.0.0')`; Railway injects `PORT`
- DB: Railway Postgres plugin; map `DB_HOST/PORT/USERNAME/PASSWORD/NAME` to the plugin's `PG*` variables
- `DB_SSL=true` enables SSL (`rejectUnauthorized: false`), needed only for external DBs like Neon; leave unset on Railway internal DB
- Set `DB_SYNC=false` after the first deploy; set `FRONTEND_URL` to the Vercel frontend origin (CORS + socket.io)

---

## Known Gotchas for Frontend Integration

1. **`GET /auth/profile` ≠ full user** — returns JWT payload only. Use `GET /users/me` for complete user data including `isActive`, `createdAt`, etc.
2. **`published` query param** — must be sent as string `'true'`/`'false'`, not boolean. Axios will serialize booleans correctly; verify if using `fetch`.
3. **Photo enrichment N+1** — `likeCount`/`hasLiked`/`isSaved` fire 3 extra queries per photo. Avoid large unfiltered lists.
4. **Comments eager-loaded in photos** — no need to fetch comments separately when you already have a `PhotoResponseDto`.
5. **Soft deletes** — deleted records are invisible by default. Restore endpoints exist for comments (admin only).
6. **Roles array** — `user.roles` is an array (e.g., `["USER"]`). Check with `.includes('ADMIN')`, not `=== 'ADMIN'`.
7. **409 Conflict** — like and bookmark POST endpoints return 409 if already exists. Handle gracefully in UI (optimistic updates may need rollback).
8. **CORS port** — backend whitelists `localhost:3001` by default. Frontend runs on `4000`. Set `FRONTEND_URL=http://localhost:4000` in backend `.env`.
