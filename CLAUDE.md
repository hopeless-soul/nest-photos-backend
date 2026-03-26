# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
# Development
npm run start:dev       # Start with hot reload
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
JWT_SECRET=<secret>
```

## Architecture

### Module Structure

Feature-based modules under `src/`: `auth`, `users`, `photos`, `comments`, `database`.

Each feature follows: **Controller → Service → TypeORM Repository → Entity**

### Authentication & Authorization

- **Local strategy** (`passport-local`): email+password login at `POST /auth/login`
- **JWT strategy** (`passport-jwt`): Bearer token auth, 1-hour expiry
- **`@UseGuards(JwtAuthGuard)`** — requires valid JWT
- **`@UseGuards(OptionalJwtGuard)`** — extracts user if token present, otherwise null
- **`@Roles(Role.ADMIN)`** + **`RolesGuard`** — role-based access (USER | ADMIN)
- **`@CurrentUser()`** decorator — extracts user from `req.user`

### Database Patterns

- TypeORM with PostgreSQL, `synchronize: true` (auto-sync schema)
- **Soft deletes** via `@DeleteDateColumn()` on all entities — use `.softDelete()` and `.restore()`
- **Optimistic locking** via `@VersionColumn()` on User
- Ownership checks in services (compare `authorId`/`userId` against `currentUser.id`)
- Admin users bypass ownership checks and see all records

### Response Serialization

- Response DTOs use `class-transformer` (`@Expose`, `@Exclude`)
- Services call `plainToInstance(ResponseDto, entity, { excludeExtraneousValues: true })`
- Global `ValidationPipe` is configured with `whitelist: true` and `forbidNonWhitelisted: true`

### Deployment

- `src/main.ts` exports a default async handler for Vercel serverless
- `vercel.json` routes all requests to `src/main.ts`
- In production, the app skips `app.listen()` and exports the Express handler instead

### CORS

Configured for `localhost:3001` and a Vercel frontend URL. Credentials and `Authorization` header are allowed.
