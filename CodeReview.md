# NestJS Code Review

Progressive review of `nest-postgre-with-auth` against the NestJS Best Practices ruleset.
Categories are covered one at a time, in priority order.

---

## 1. Architecture (CRITICAL)

Six rules: `arch-avoid-circular-deps`, `arch-feature-modules`, `arch-module-sharing`, `arch-single-responsibility`, `arch-use-repository-pattern`, `arch-use-events`

---

### `arch-avoid-circular-deps` — PASS (with workaround)

`BookmarksModule` registers `Photo` entity directly via `TypeOrmModule.forFeature([Bookmark, Photo])` instead of importing `PhotosModule`, avoiding the circular dependency that would arise since `PhotosModule` imports `BookmarksModule`.

**Hidden risk:** if `PhotosService` grows logic that `BookmarksService` needs (e.g. a custom `PhotosRepository`), the entity-import trick won't be enough and `forwardRef()` becomes necessary. The existing comment in `bookmarks.module.ts` covers this adequately.

---

### `arch-feature-modules` — PASS

`auth/`, `users/`, `photos/`, `comments/`, `likes/`, `bookmarks/` — all organized by feature, not by technical layer (`controllers/`, `services/`). Correct pattern.

---

### `arch-module-sharing` — MINOR ISSUE

`Photo` entity is registered in two modules:
- `PhotosModule` → `TypeOrmModule.forFeature([Photo])`
- `BookmarksModule` → `TypeOrmModule.forFeature([Bookmark, Photo])`

This is an intentional circular-dep workaround. NestJS scopes repositories per module so it works, but if a custom `PhotoRepository` class is introduced later it would need duplicating too.

`LikesModule` is imported in both `PhotosModule` and `BookmarksModule` — correct, NestJS deduplicates module singletons.

---

### `arch-single-responsibility` — ISSUE

`PhotosService` (187 lines) handles five distinct concerns:

1. Core CRUD (`create`, `findOne`, `findAll`, `update`, `remove`)
2. Soft delete lifecycle (`restore`, `hardRemove`, `findAllWithDeleted`)
3. Feed queries (`getFeed`, `getPublicFeed`, `getPublicUserPhotos`)
4. Photo enrichment (`enrichPhotos` — calls LikesService + BookmarksService per photo)
5. Admin stats (`getDailyStats` — 10-iteration loop with N+1 queries)

**Recommended split:**

```typescript
// src/photos/photo-stats.service.ts
@Injectable()
export class PhotoStatsService {
  constructor(
    @InjectRepository(Photo)
    private photosRepository: Repository<Photo>,
  ) {}

  async getDailyStats(): Promise<{ date: string; count: number }[]> { ... }
}
```

Register `PhotoStatsService` as an additional provider in `PhotosModule`. The enrichment logic in `enrichPhotos` is also a candidate for a dedicated `PhotoEnrichmentService`, making it independently testable without mocking the full `PhotosService`.

---

### `arch-use-repository-pattern` — ISSUE (testability)

All services inject TypeORM's `Repository<Entity>` directly. This forces unit tests to mock ~30 TypeORM methods. A thin custom repository exposes only the methods the domain actually uses:

```typescript
// src/photos/photos.repository.ts
@Injectable()
export class PhotosRepository {
  constructor(
    @InjectRepository(Photo)
    private readonly repo: Repository<Photo>,
  ) {}

  findWithRelations(id: number): Promise<Photo | null> {
    return this.repo.findOne({
      where: { id },
      relations: { comments: { author: true }, author: true },
    });
  }

  findPublished(take?: number): Promise<Photo[]> {
    return this.repo.find({
      where: { isPublished: true },
      order: { createdAt: 'DESC' },
      take,
    });
  }
}
```

In tests, mock `PhotosRepository` (4 methods) instead of TypeORM's full `Repository` (30+ methods). **Priority: medium — this is a testability improvement, not a bug.**

---

### `arch-use-events` — MISSING

No `EventEmitter2` / `@OnEvent` anywhere. Currently three operations chain service calls inline:

- `LikesService.like()` → saves like, re-queries count
- `PhotosService.enrichPhotos()` → calls 2–3 services per photo inline
- `BookmarksService.save()` → saves, then enriches

The benefit here is **decoupling**, not performance. Adding a notification feature today requires modifying `LikesService`. With events:

```typescript
// likes.service.ts
async like(photoId: number, user: any) {
  // ...save like...
  this.eventEmitter.emit('photo.liked', new PhotoLikedEvent(photoId, user.userId));
  return { likeCount };
}

// notifications.service.ts
@OnEvent('photo.liked')
async handlePhotoLiked(event: PhotoLikedEvent) {
  // zero changes to LikesService
}
```

Install: `npm install @nestjs/event-emitter`. Emitting events now (even with no listeners) makes the codebase ready for notifications, analytics, or audit logs without touching business logic later.

---

### Architecture Summary

| Rule | Status | Priority |
|------|--------|----------|
| `arch-avoid-circular-deps` | PASS | — |
| `arch-feature-modules` | PASS | — |
| `arch-module-sharing` | Minor (duplicate Photo registration) | Low |
| `arch-single-responsibility` | Issue: stats + enrichment mixed into PhotosService | Medium |
| `arch-use-repository-pattern` | Missing: direct TypeORM repos hurt testability | Medium |
| `arch-use-events` | Missing entirely | Medium |

**Most impactful fix:** custom repository layer (`arch-use-repository-pattern`) unlocks proper unit testing. Follow with `arch-use-events` to future-proof for features like notifications.

---

## 2. Dependency Injection (CRITICAL)

Six rules: `di-avoid-service-locator`, `di-interface-segregation`, `di-liskov-substitution`, `di-prefer-constructor-injection`, `di-scope-awareness`, `di-use-interfaces-tokens`

---

### `di-avoid-service-locator` — PASS

No `ModuleRef` usage found. No manual `get()` or `resolve()` calls anywhere. All dependencies are resolved at startup through the DI container. Correct.

---

### `di-prefer-constructor-injection` — PASS

Every service, guard, and strategy uses constructor injection exclusively. No `@Inject()` on properties. Examples:

```typescript
// auth.service.ts
constructor(
  private usersService: UsersService,
  private jwtService: JwtService,
) {}

// roles.guard.ts
constructor(private reflector: Reflector) {}
```

Clean across the board.

---

### `di-scope-awareness` — PASS (with one note)

All providers use the default **singleton** scope, which is correct for this application — no request-specific state is stored on service instances. Services are stateless: they receive data via method arguments and delegate to repositories.

**One thing to be aware of:** `JwtStrategy.validate()` returns a plain object (`{ userId, email, username, roles }`) that Passport attaches to `req.user`. This is safe in singleton scope because the return value is per-request (not stored on the class). No change needed.

---

### `di-interface-segregation` — ISSUE: fat `user: any` contract

Every service method that needs the current user accepts `user: any`. This is a fat, untyped contract — callers could pass anything, and IDEs/TypeScript provide no autocomplete or safety.

**Current pattern (5 services affected):**
```typescript
// photos.service.ts
async findAll(user: any, query: QueryPhotoDto) { ... }
async findOne(id: number, user: any) { ... }
async update(id: number, dto: UpdatePhotoDto, user: any) { ... }

// comments.service.ts
async create(dto: CreateCommentDto, user: any) { ... }
async softDelete(id: number, user: any) { ... }

// likes.service.ts
async like(photoId: number, user: any) { ... }

// bookmarks.service.ts
async save(photoId: number, user: any) { ... }
```

**Fix — define a shared interface once:**

```typescript
// src/auth/interfaces/jwt-payload.interface.ts
export interface JwtPayload {
  userId: number;
  email: string;
  username: string;
  roles: Role[];
}
```

Then replace all `user: any` with `user: JwtPayload`. This enforces the correct shape at the call site, catches mistakes at compile time, and documents what the JWT actually contains.

`@CurrentUser()` decorator should return `JwtPayload` too:

```typescript
// src/auth/decorators/current-user.decorator.ts
export const CurrentUser = createParamDecorator(
  (data: unknown, ctx: ExecutionContext): JwtPayload => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  },
);
```

**Impact:** High. Affects every service and controller. No runtime behavior changes — pure type safety improvement.

---

### `di-liskov-substitution` — N/A (no abstractions to violate)

LSP applies when you have an interface and multiple implementations. This codebase has no custom interface/implementation pairs — everything is injected as a concrete class. LSP is not violated because it is not exercised.

**This connects directly to `di-use-interfaces-tokens` below** — if you introduce interfaces for services, you must ensure implementations honor LSP.

---

### `di-use-interfaces-tokens` — ISSUE (low priority for monolith)

All services are injected by their concrete class, not an interface:

```typescript
// AuthService depends on the concrete UsersService class
constructor(private usersService: UsersService) {}
```

The NestJS best practice is to inject by interface token so the concrete implementation can be swapped (e.g. for testing or for providing a different strategy):

```typescript
// src/users/interfaces/users-service.interface.ts
export interface IUsersService {
  findOneByEmail(email: string): Promise<User>;
  create(dto: CreateUserDto, currentUser: JwtPayload | null): Promise<Omit<User, 'password'>>;
}

export const USERS_SERVICE = 'USERS_SERVICE';

// users.module.ts
providers: [{ provide: USERS_SERVICE, useClass: UsersService }],
exports: [USERS_SERVICE],

// auth.service.ts
constructor(@Inject(USERS_SERVICE) private usersService: IUsersService) {}
```

**Honest assessment for this project:** this is medium-priority for a monolith. The real payoff is in testing (mock the interface token, not the class) and if you ever move `UsersModule` into a microservice. For the current scale, it is acceptable to keep concrete injection and revisit when adding a test suite.

---

### Dependency Injection Summary

| Rule | Status | Priority |
|------|--------|----------|
| `di-avoid-service-locator` | PASS | — |
| `di-prefer-constructor-injection` | PASS | — |
| `di-scope-awareness` | PASS | — |
| `di-interface-segregation` | Issue: `user: any` in 5+ services | High |
| `di-liskov-substitution` | N/A — no abstractions exist yet | — |
| `di-use-interfaces-tokens` | Missing — concrete class injection throughout | Low-Medium |

**Most impactful fix:** Create `JwtPayload` interface and replace all `user: any` (`di-interface-segregation`). Zero runtime risk, immediate type safety across the entire codebase. Can be done in one pass.

---

## 3. Error Handling (HIGH)

Three rules: `error-use-exception-filters`, `error-throw-http-exceptions`, `error-handle-async-errors`

---

### `error-throw-http-exceptions` — PASS

All services throw proper NestJS HTTP exceptions — never raw `Error` objects or strings:

| Location | Exception | Correct? |
|----------|-----------|----------|
| `UsersService` | `NotFoundException`, `ConflictException` | Yes |
| `PhotosService` | `NotFoundException` | Yes |
| `CommentsService` | `NotFoundException`, `ForbiddenException` | Yes |
| `LikesService` | `ConflictException`, `NotFoundException` | Yes |
| `BookmarksService` | `NotFoundException`, `ConflictException` | Yes |
| `LocalStrategy` | `UnauthorizedException` | Yes |
| `OptionalJwtGuard` | `UnauthorizedException` | Yes |

The comment in `LikesService` that explains *why* the pre-check is preferred over catching `QueryFailedError` is especially good practice.

---

### `error-handle-async-errors` — BUG: login with unknown email returns 404

**Critical path:** `POST /auth/login` → `LocalStrategy.validate()` → `AuthService.validateUser()` → `UsersService.findOneByEmail()`

`findOneByEmail` throws `NotFoundException` when the email doesn't exist:

```typescript
// users.service.ts:78
if (!user) throw new NotFoundException(`User with email ${email} not found`);
```

`AuthService.validateUser()` does not catch this — the exception propagates straight through:

```typescript
async validateUser(email: string, password: string): Promise<any> {
  const user = await this.usersService.findOneByEmail(email); // throws NotFoundException
  if (user && await bcrypt.compare(password, user.password)) { ... }
  return null; // never reached
}
```

`LocalStrategy.validate()` only handles a `null` return — not a thrown exception:

```typescript
async validate(email: string, password: string) {
  const user = await this.authService.validateUser(email, password); // 404 propagates
  if (!user) throw new UnauthorizedException(); // never reached
  return user;
}
```

**Result:** a login attempt with an unregistered email returns **404 Not Found** instead of **401 Unauthorized**. This is both a bug and a user enumeration vulnerability — an attacker can distinguish "email not registered" (404) from "wrong password" (401).

**Fix:** catch and swallow in `validateUser`:

```typescript
async validateUser(email: string, password: string): Promise<any> {
  try {
    const user = await this.usersService.findOneByEmail(email);
    if (user && await bcrypt.compare(password, user.password)) {
      const { password, ...result } = user;
      return result;
    }
    return null;
  } catch {
    return null; // treat "not found" and "wrong password" identically
  }
}
```

`LocalStrategy` then gets `null` and throws `UnauthorizedException` as intended. Both wrong email and wrong password return 401 — no leakage.

**Secondary async issue — `getDailyStats` sequential loop:**

```typescript
// photos.service.ts:163
for (let i = days - 1; i >= 0; i--) {
  // ...
  const count = await this.photosRepository.count({ ... }); // 10 sequential awaits
  result.push({ date: format(date, 'MMM d'), count });
}
```

Ten sequential DB queries with no error handling. If the DB connection drops mid-loop, a raw TypeORM `QueryFailedError` bubbles up as a 500. At minimum these should run in parallel — this is covered more under the Performance category (`perf-optimize-database`).

**Also noted:** `photos.controller.ts:37` has a debug log left in production code:

```typescript
console.log('incoming body:', createPhotoDto); // ← should be removed
```

This logs every photo creation body to stdout in production. Remove it or replace with a structured logger.

---

### `error-use-exception-filters` — MISSING

No custom exception filter exists anywhere. `main.ts` registers only `ValidationPipe` — the default NestJS exception filter handles everything else.

**What falls through unhandled:**

1. **TypeORM `QueryFailedError`** — e.g. a unique constraint violation that slips past the pre-check (race condition on like/bookmark), or a connection timeout. These surface as 500s with a raw TypeORM stack trace in the response body in development, and an opaque 500 in production. There is no sanitization or logging.

2. **No structured error logging** — errors are silently swallowed by NestJS's default filter. There's no way to observe which errors are occurring in production without a logging integration.

**Recommended fix — global exception filter:**

```typescript
// src/common/filters/http-exception.filter.ts
import { ExceptionFilter, Catch, ArgumentsHost, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { Request, Response } from 'express';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      message = typeof body === 'string' ? body : (body as any).message;
    } else if (exception instanceof QueryFailedError) {
      // unique violation (Postgres error code 23505)
      if ((exception as any).code === '23505') {
        status = HttpStatus.CONFLICT;
        message = 'Resource already exists';
      } else {
        this.logger.error('Database error', exception.stack);
      }
    } else {
      this.logger.error('Unhandled exception', (exception as Error)?.stack);
    }

    response.status(status).json({
      statusCode: status,
      message,
      timestamp: new Date().toISOString(),
      path: request.url,
    });
  }
}
```

Register globally in `main.ts`:

```typescript
app.useGlobalFilters(new GlobalExceptionFilter());
```

This closes the gap for race-condition constraint violations in `LikesService` and `BookmarksService`, and gives you a single place to add logging/APM later.

---

### Error Handling Summary

| Rule | Status | Priority |
|------|--------|----------|
| `error-throw-http-exceptions` | PASS — all services use NestJS exceptions | — |
| `error-handle-async-errors` | **BUG** — login with unknown email returns 404, not 401 | Critical |
| `error-use-exception-filters` | Missing — TypeORM errors surface as raw 500s | High |

**Fix in priority order:**
1. **Immediately:** Wrap `usersService.findOneByEmail()` in a try/catch in `AuthService.validateUser()` — this is a live bug affecting auth.
2. **Soon:** Add `GlobalExceptionFilter` to sanitize TypeORM errors and add structured logging.
3. **Cleanup:** Remove `console.log` from `PhotosController.create()`.

---

## 4. Security (HIGH)

Five rules: `security-auth-jwt`, `security-validate-all-input`, `security-use-guards`, `security-sanitize-output`, `security-rate-limiting`

---

### `security-use-guards` — BUG: hard delete is missing `@Roles`

`DELETE /comments/:id/hard` applies `RolesGuard` but has no `@Roles()` decorator:

```typescript
// comments.controller.ts:86
@Delete(':id/hard')
@UseGuards(AuthGuard('jwt'), RolesGuard) // ← RolesGuard present
@HttpCode(HttpStatus.NO_CONTENT)
hardDelete(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.commentsService.hardDelete(id);
    // ← no @Roles() decorator
}
```

`RolesGuard.canActivate()` explicitly returns `true` when no roles metadata is found:

```typescript
// roles.guard.ts:16
if (!requiredRoles) return true;
```

**Result:** any authenticated user (including `Role.USER`) can permanently hard delete any comment. The CLAUDE.md documents this as ADMIN-only. Add `@Roles(Role.ADMIN)` to fix.

All other guarded routes are correctly configured. Public routes (`GET /photos/public`, `GET /comments/photo/:photoId`, `GET /likes/photo/:photoId`, `GET /users/public/:username`) are intentionally unguarded and correct.

---

### `security-auth-jwt` — TWO ISSUES

**Issue 1: `isActive` not checked during login**

`findOneByEmail` selects `isActive`:

```typescript
// users.service.ts:76
select: ['id', 'email', 'username', 'password', 'roles', 'isActive']
```

But `AuthService.validateUser()` only checks the password — not `isActive`:

```typescript
if (user && await bcrypt.compare(password, user.password)) {
    const { password, ...result } = user;
    return result; // isActive is never checked
}
```

A soft-deleted or deactivated user (`isActive: false`) can still log in successfully. Fix:

```typescript
if (user && user.isActive && await bcrypt.compare(password, user.password)) {
```

**Issue 2: JWT secret uses `config.get()` instead of `config.getOrThrow()`**

`JwtStrategy` correctly uses `getOrThrow` (throws at startup if `JWT_SECRET` is missing):

```typescript
// jst.strategy.ts:10
secretOrKey: configService.getOrThrow<string>('JWT_SECRET'),
```

But `authConfig` (which signs tokens) uses `config.get()`:

```typescript
// auth.config.ts:5
secret: config.get<string>('JWT_SECRET'), // returns undefined silently
```

If `JWT_SECRET` is absent from `.env`, the app signs tokens with `undefined` as the secret. `JwtStrategy` would then fail to verify them at runtime (it throws on startup) — but the inconsistency is a latent footgun. Use `getOrThrow` in both places:

```typescript
secret: config.getOrThrow<string>('JWT_SECRET'),
```

**Other JWT notes (acceptable):**
- 1-hour expiry — reasonable
- HS256 algorithm (implicit default) — fine for a monolith
- No refresh token — acceptable tradeoff for this scale; token rotation would add complexity
- No `issuer`/`audience` claims — low risk for a single-service app

---

### `security-validate-all-input` — MOSTLY PASS, one gap

Global `ValidationPipe` is configured correctly (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`). All DTOs use `class-validator`.

**Gap: `CreatePhotoDto.description` has no `@MaxLength`**

```typescript
// create-photo.dto.ts:8
@IsString()
description: string; // ← no length cap
```

A client can POST a 10 MB string as the description. Add `@MaxLength(2000)` (or whatever your product limit is).

**Minor: `@IsString()` alone allows empty strings**

`username`, `title`, `description` all accept `""` because `@IsString()` only validates the type. Consider adding `@IsNotEmpty()` to fields that should never be blank.

Everything else is solid:
- `CreateCommentDto.body`: `@MinLength(1)` + `@MaxLength(500)` — correct
- `CreateUserDto.password`: `@MinLength(8)` — acceptable baseline
- `CreateUserDto.roles`: `@IsEnum(Role, { each: true })` — correct; role enforcement happens in service
- `QueryPhotoDto`: `@Transform` + typed validators on all query params — correct
- `@IsUrl({ require_protocol: true })` on photo URL blocks `javascript:` and bare paths — correct

---

### `security-sanitize-output` — PASS on data leakage, missing HTTP headers

**Data leakage: PASS**

- `password` column has `select: false` — excluded from all queries unless explicitly re-selected
- Response DTOs use `@Expose`/`@Exclude` with `excludeExtraneousValues: true` — only whitelisted fields are serialized
- `plainToInstance()` is called consistently in every service method that returns user-facing data
- `AuthorDto` exposes only `id`, `username`, `email`, `avatarUrl` — no sensitive fields

**HTTP security headers: MISSING**

`helmet` is not in `package.json` and not applied in `main.ts`. Without it, responses lack:

| Header | Risk if absent |
|--------|----------------|
| `X-Content-Type-Options: nosniff` | MIME-type sniffing attacks |
| `X-Frame-Options: DENY` | Clickjacking |
| `Strict-Transport-Security` | Downgrade attacks |
| `X-XSS-Protection` | Legacy browser XSS |
| `Content-Security-Policy` | XSS via injected scripts |

Fix — add to `main.ts` before the CORS config:

```typescript
import helmet from 'helmet';
// ...
app.use(helmet());
```

Install: `npm install helmet`

Since this is a pure JSON API (no HTML), the CSP risk is lower than for a server-rendered app, but the other headers (`X-Frame-Options`, `X-Content-Type-Options`, `HSTS`) are still valuable at zero cost.

---

### `security-rate-limiting` — MISSING

No `@nestjs/throttler`, no custom rate-limiting middleware. Every endpoint — including `POST /auth/login` — is open to unlimited requests.

**Highest-risk endpoints with no rate limiting:**
- `POST /auth/login` — brute-force password attacks
- `POST /users` — account enumeration / spam registration
- `POST /likes/photo/:photoId` — spam/abuse (somewhat mitigated by the 409 duplicate check)

**Fix:**

```bash
npm install @nestjs/throttler
```

```typescript
// app.module.ts
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';

@Module({
  imports: [
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 60 }]), // 60 req/min default
    // ...
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard }, // applied globally
  ],
})
```

Then tighten the login endpoint specifically:

```typescript
// auth.controller.ts
import { Throttle } from '@nestjs/throttler';

@Post('login')
@Throttle({ default: { ttl: 60000, limit: 5 } }) // 5 attempts/min
login(@Request() req) { ... }
```

Use `@SkipThrottle()` on public read endpoints (`GET /photos/public`, etc.) if the global limit is too restrictive for them.

---

### Security Summary

| Rule | Status | Priority |
|------|--------|----------|
| `security-use-guards` | **BUG** — `DELETE /comments/:id/hard` missing `@Roles(Role.ADMIN)` | Critical |
| `security-auth-jwt` | **2 issues** — `isActive` not checked; `config.get` vs `getOrThrow` | High |
| `security-validate-all-input` | Mostly PASS — `description` missing `@MaxLength` | Low |
| `security-sanitize-output` | PASS on data leakage; missing `helmet` headers | Medium |
| `security-rate-limiting` | Missing entirely | High |

**Fix in priority order:**
1. **Immediately:** Add `@Roles(Role.ADMIN)` to `DELETE /comments/:id/hard`.
2. **Immediately:** Add `user.isActive` check in `AuthService.validateUser()`.
3. **Soon:** Use `config.getOrThrow` in `auth.config.ts`; add `helmet`; add `@nestjs/throttler`.
4. **Cleanup:** Add `@MaxLength` to `CreatePhotoDto.description`.

---

## 5. Performance (HIGH)

Four rules: `perf-async-hooks`, `perf-use-caching`, `perf-optimize-database`, `perf-lazy-loading`

---

### `perf-lazy-loading` — N/A

Lazy module loading via `LazyModuleLoader` is not used. With 7 small feature modules this is appropriate — startup overhead is negligible. Not a concern at this scale.

---

### `perf-async-hooks` — MINOR: no lifecycle hooks, logging always on

No `OnModuleInit`, `OnApplicationBootstrap`, or `OnModuleDestroy` hooks exist. None are required for the current functionality.

**One real issue:** `logging: true` is hardcoded in `database.config.ts`:

```typescript
logging: true, // logs every SQL query to stdout unconditionally
```

In production this floods your Vercel log output with every SELECT, INSERT, and UPDATE. It also reveals table structure to anyone with log access. Change to:

```typescript
logging: config.get('NODE_ENV') !== 'production',
```

**Serverless connection pooling note:** The Vercel deployment has no `extra` pool configuration. TypeORM defaults to a pool of 10 connections per process. On Vercel, each function instance gets its own pool — under moderate traffic you can exhaust Neon's connection limit (25 on the free tier) across concurrent cold starts. Consider adding:

```typescript
extra: {
  max: 2,       // keep pool small per serverless instance
  idleTimeoutMillis: 10000,
},
```

Or adopt a connection proxy like PgBouncer/Neon's built-in pooling mode.

---

### `perf-optimize-database` — THREE ISSUES

**Issue 1: `getDailyStats` runs 10 sequential awaited queries in a loop**

```typescript
// photos.service.ts:163
for (let i = days - 1; i >= 0; i--) {
  // ...
  const count = await this.photosRepository.count({ ... }); // 10 round-trips
  result.push({ ... });
}
```

Ten sequential DB round-trips, each 1–5 ms on a co-located DB but 20–100 ms on Neon (remote). That's 200–1000 ms for a single admin request. Replace with one grouped query:

```typescript
async getDailyStats(): Promise<{ date: string; count: number }[]> {
  const rows = await this.photosRepository
    .createQueryBuilder('photo')
    .select("TO_CHAR(photo.createdAt, 'Mon DD')", 'date')
    .addSelect('COUNT(*)', 'count')
    .where('photo.createdAt >= NOW() - INTERVAL :days', { days: '10 days' })
    .andWhere('photo.deletedAt IS NULL')
    .groupBy("TO_CHAR(photo.createdAt, 'Mon DD'), DATE(photo.createdAt)")
    .orderBy('DATE(photo.createdAt)', 'ASC')
    .getRawMany();

  return rows.map(r => ({ date: r.date, count: Number(r.count) }));
}
```

One query regardless of the day range. Bonus: gaps (days with zero photos) are omitted — which is actually more accurate than the current implementation which fills them with `0`.

**Issue 2: `enrichPhotos` fires 2–3 DB queries per photo (N+1)**

Already noted in the codebase comments. For N photos: `3N` queries. On a feed of 20 photos that's 60 DB round-trips.

```typescript
// photos.service.ts:37-43 — fires per photo:
likeCount: await this.likesService.getLikeCount(photo.id),   // SELECT COUNT
hasLiked:  await this.likesService.hasUserLiked(photo.id, userId), // SELECT 1
isSaved:   await this.bookmarksService.hasUserSaved(photo.id, userId), // SELECT 1
```

The correct fix is to add batch methods to `LikesService` and `BookmarksService`:

```typescript
// likes.service.ts — add batch methods
async getLikeCountBatch(photoIds: number[]): Promise<Map<number, number>> {
  const rows = await this.likesRepository
    .createQueryBuilder('like')
    .select('like.photoId', 'photoId')
    .addSelect('COUNT(*)', 'count')
    .where('like.photoId IN (:...ids)', { ids: photoIds })
    .groupBy('like.photoId')
    .getRawMany();
  return new Map(rows.map(r => [r.photoId, Number(r.count)]));
}

async getUserLikedBatch(photoIds: number[], userId: number): Promise<Set<number>> {
  const rows = await this.likesRepository.find({
    where: { photoId: In(photoIds), userId },
    select: ['photoId'],
  });
  return new Set(rows.map(r => r.photoId));
}
```

`enrichPhotos` then becomes 2–3 queries total regardless of list size:

```typescript
private async enrichPhotos(photos: Photo[], userId?: number) {
  const ids = photos.map(p => p.id);
  const countMap = await this.likesService.getLikeCountBatch(ids);
  const likedSet = userId ? await this.likesService.getUserLikedBatch(ids, userId) : new Set();
  const savedSet = userId ? await this.bookmarksService.getUserSavedBatch(ids, userId) : new Set();

  return photos.map(photo => ({
    ...photo,
    likeCount: countMap.get(photo.id) ?? 0,
    hasLiked: likedSet.has(photo.id),
    isSaved: savedSet.has(photo.id),
  }));
}
```

**Issue 3: `Photo.comments` is eagerly loaded at the entity level**

```typescript
// photo.entity.ts:25
@OneToMany(() => Comment, (comment) => comment.photo, { eager: true })
comments: Comment[];
```

`eager: true` on the entity means TypeORM fires a JOIN for comments on **every** `photosRepository.find()` call, even when comments aren't needed (e.g. `getDailyStats`, `findAll` for admin filtering). You can't opt out per-query.

The services already pass `relations: { comments: { author: true } }` explicitly everywhere comments are wanted. Remove `eager: true` from the entity and let the explicit relation options control it:

```typescript
// photo.entity.ts
@OneToMany(() => Comment, (comment) => comment.photo) // remove eager: true
comments: Comment[];
```

No service changes needed — the explicit `relations` options already do the job.

**Missing indexes** (low effort, high payoff):

| Column | Query pattern | Fix |
|--------|--------------|-----|
| `photo.isPublished` | Feed, public feed, public user photos | `@Index()` on `isPublished` |
| `photo.author_id` | TypeORM FK — may be created automatically | Verify with `\d photo` in psql |
| `comment.photoId` | All comments for a photo | `@Index()` on `photoId` |
| `like.photoId` | Count, hasLiked — covered by `@Unique(['userId','photoId'])` composite | OK |

Add `@Index()` from `typeorm` to the relevant columns:

```typescript
// photo.entity.ts
@Index()
@Column('boolean')
isPublished: boolean;
```

---

### `perf-use-caching` — MISSING

No caching anywhere. Three endpoints are strong candidates:

| Endpoint | Staleness tolerance | Benefit |
|----------|--------------------|---------|
| `GET /photos/public` | 60 s | Hits the DB on every unauthenticated page load |
| `GET /photos/stats/daily` | 5 min | Admin panel; results change at most once per day |
| `GET /likes/photo/:photoId` | 5 s | Public endpoint, called per photo on every render |

The lightest implementation uses NestJS's built-in cache module (in-memory, zero infrastructure):

```bash
npm install @nestjs/cache-manager
```

```typescript
// app.module.ts
import { CacheModule } from '@nestjs/cache-manager';

@Module({
  imports: [
    CacheModule.register({ ttl: 60000, isGlobal: true }),
    // ...
  ],
})
```

```typescript
// photos.controller.ts
import { UseInterceptors, CacheInterceptor, CacheTTL } from '@nestjs/cache-manager';

@Get('public')
@UseInterceptors(CacheInterceptor)
@CacheTTL(60000) // 60 seconds
getPublicFeed() { ... }
```

For production use Redis (`@nestjs/cache-manager` with `cache-manager-redis-store`) to share the cache across Vercel function instances — in-memory caching doesn't survive between cold starts.

---

### Performance Summary

| Rule | Status | Priority |
|------|--------|----------|
| `perf-lazy-loading` | N/A — 7 modules, startup not a concern | — |
| `perf-async-hooks` | Minor — `logging: true` always on; no serverless pool config | Low |
| `perf-optimize-database` | **3 issues** — stats loop, enrichPhotos N+1, eager comments | High |
| `perf-use-caching` | Missing entirely | Medium |

**Fix in priority order:**
1. **High impact:** Replace `getDailyStats` loop with a single grouped SQL query.
2. **High impact:** Add batch methods to `LikesService`/`BookmarksService` and update `enrichPhotos` — this is the biggest query reduction for real traffic.
3. **Easy win:** Remove `eager: true` from `Photo.comments` entity.
4. **Easy win:** Set `logging` to dev-only in `database.config.ts`.
5. **Medium:** Add `@Index()` to `photo.isPublished` and `comment.photoId`.
6. **Medium:** Add `CacheModule` with in-memory cache for public endpoints; plan Redis for production.

---

## 6. Testing (MEDIUM-HIGH)

Three rules: `test-use-testing-module`, `test-e2e-supertest`, `test-mock-external-services`

---

### Current State

**Zero unit tests exist.** No `*.spec.ts` files in `src/`. The test suite is one boilerplate e2e file that checks only the root endpoint. The tooling is installed (`@nestjs/testing`, `supertest`, `jest`, `ts-jest`) but entirely unused.

---

### `test-e2e-supertest` — EXISTS BUT BROKEN

The scaffold at `test/app.e2e-spec.ts` has two structural issues:

**Problem 1: `beforeEach` instead of `beforeAll`**

```typescript
beforeEach(async () => {         // ← wrong — spins up a new app before EVERY test
  const moduleFixture = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  app = moduleFixture.createNestApplication();
  await app.init();
});
```

`AppModule` imports a live database connection. Creating a new app per test means a new DB connection pool per test — slow, and leaks connections. Use `beforeAll`/`afterAll`:

```typescript
describe('AppController (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close(); // closes DB connections, prevents open handle warnings
  });

  it('GET / returns Hello World', () => {
    return request(app.getHttpServer()).get('/').expect(200).expect('Hello World!');
  });
});
```

**Problem 2: No `afterAll` / `app.close()`**

Without `app.close()`, the TypeORM connection pool stays open after tests finish, causing Jest's "open handles" warning and occasionally making the process hang.

---

### `test-use-testing-module` — MISSING

No unit tests exist for any service. The highest-risk business logic — auth validation, role enforcement, ownership checks — runs untested. Below are the five most critical units to cover, ordered by risk:

**1. `AuthService.validateUser()` — covers the live 404 bug found in this review**

```typescript
// src/auth/auth.service.spec.ts
describe('AuthService', () => {
  let service: AuthService;
  let usersService: jest.Mocked<UsersService>;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: JwtService, useValue: { sign: jest.fn(() => 'token') } },
        { provide: UsersService, useValue: { findOneByEmail: jest.fn() } },
      ],
    }).compile();

    service = module.get(AuthService);
    usersService = module.get(UsersService);
  });

  it('returns null when user not found (no 404 leak)', async () => {
    usersService.findOneByEmail.mockRejectedValue(new NotFoundException());
    const result = await service.validateUser('x@x.com', 'wrong');
    expect(result).toBeNull(); // must not throw
  });

  it('returns null when password is wrong', async () => {
    usersService.findOneByEmail.mockResolvedValue({
      id: 1, email: 'a@a.com', username: 'a', password: await bcrypt.hash('correct', 10),
      roles: [Role.USER], isActive: true,
    } as User);
    const result = await service.validateUser('a@a.com', 'wrong');
    expect(result).toBeNull();
  });

  it('returns null when user is inactive', async () => {
    usersService.findOneByEmail.mockResolvedValue({
      id: 1, email: 'a@a.com', username: 'a', password: await bcrypt.hash('pass', 10),
      roles: [Role.USER], isActive: false,
    } as User);
    const result = await service.validateUser('a@a.com', 'pass');
    expect(result).toBeNull();
  });

  it('returns user without password on valid credentials', async () => {
    const hashed = await bcrypt.hash('pass', 10);
    usersService.findOneByEmail.mockResolvedValue({
      id: 1, email: 'a@a.com', username: 'a', password: hashed,
      roles: [Role.USER], isActive: true,
    } as User);
    const result = await service.validateUser('a@a.com', 'pass');
    expect(result).not.toHaveProperty('password');
    expect(result?.id).toBe(1);
  });
});
```

**2. `UsersService.create()` — role enforcement**

```typescript
it('ignores requested roles for non-admin callers', async () => {
  usersRepository.findOneBy.mockResolvedValue(null);
  usersRepository.create.mockReturnValue({ roles: [Role.USER] } as User);
  usersRepository.save.mockResolvedValue({ id: 1, roles: [Role.USER] } as User);

  await service.create(
    { email: 'a@a.com', username: 'a', password: 'pass1234', roles: [Role.ADMIN] },
    { roles: [Role.USER] }, // non-admin caller
  );

  const created = usersRepository.create.mock.calls[0][0];
  expect(created.roles).toEqual([Role.USER]); // ADMIN silently dropped
});

it('allows admin callers to assign roles', async () => {
  // ...
  await service.create({ ..., roles: [Role.ADMIN] }, { roles: [Role.ADMIN] });
  expect(usersRepository.create.mock.calls[0][0].roles).toContain(Role.ADMIN);
});
```

**3. `CommentsService.softDelete()` — ownership + admin bypass**

```typescript
it('throws 403 when non-owner non-admin tries to delete', async () => {
  commentsRepository.findOne.mockResolvedValue({ id: 1, authorId: 99 } as Comment);
  await expect(
    service.softDelete(1, { userId: 1, roles: [Role.USER] }),
  ).rejects.toThrow(ForbiddenException);
});

it('allows admin to delete any comment', async () => {
  commentsRepository.findOne.mockResolvedValue({ id: 1, authorId: 99 } as Comment);
  commentsRepository.softDelete.mockResolvedValue(undefined);
  await expect(
    service.softDelete(1, { userId: 1, roles: [Role.ADMIN] }),
  ).resolves.not.toThrow();
});
```

**4. `RolesGuard`** — pure logic, easiest to unit test, zero mocking needed:

```typescript
it('returns true when no roles required', () => {
  reflector.getAllAndOverride.mockReturnValue(undefined);
  expect(guard.canActivate(mockContext)).toBe(true);
});

it('returns false when user lacks required role', () => {
  reflector.getAllAndOverride.mockReturnValue([Role.ADMIN]);
  mockContext.switchToHttp().getRequest.mockReturnValue({ user: { roles: [Role.USER] } });
  expect(guard.canActivate(mockContext)).toBe(false);
});
```

---

### `test-mock-external-services` — BLOCKED BY `user: any`

The `user: any` pattern found in the DI review directly hurts testability. Without a `JwtPayload` interface, there's no canonical test fixture for the current user — every test file invents its own object shape and there's no compile-time guarantee they match what the real JWT produces.

Once `JwtPayload` is defined (from the DI category fix), test fixtures become typed and reusable:

```typescript
// src/auth/test-helpers/mock-user.ts
export const mockAdminUser: JwtPayload = {
  userId: 1, email: 'admin@test.com', username: 'admin', roles: [Role.ADMIN],
};

export const mockRegularUser: JwtPayload = {
  userId: 2, email: 'user@test.com', username: 'user', roles: [Role.USER],
};
```

**External dependency mocking pattern** (for TypeORM repositories):

```typescript
const mockRepository = {
  find: jest.fn(),
  findOne: jest.fn(),
  findOneBy: jest.fn(),
  save: jest.fn(),
  create: jest.fn(),
  softRemove: jest.fn(),
  restore: jest.fn(),
  count: jest.fn(),
  remove: jest.fn(),
};

providers: [
  PhotosService,
  { provide: getRepositoryToken(Photo), useValue: mockRepository },
],
```

Once the custom repository layer (`arch-use-repository-pattern`) is in place, mocks shrink to only the methods your domain actually uses (3–5 instead of 30+).

---

### Testing Summary

| Rule | Status | Priority |
|------|--------|----------|
| `test-use-testing-module` | **Missing** — zero unit tests for any service | High |
| `test-e2e-supertest` | **Broken** — `beforeEach` + missing `afterAll`/`app.close()` | Medium |
| `test-mock-external-services` | Blocked — no tests to mock in | Follows from above |

**Recommended starting order:**
1. Fix the e2e scaffold (`beforeAll`, `afterAll`) — 5 minutes.
2. Write `AuthService` unit tests first — they cover the live 404 bug from category 3 and are the highest-risk path in the app.
3. Add `UsersService.create()` and `CommentsService.softDelete()` — cover the two permission enforcement paths.
4. Add `RolesGuard` unit test — pure logic, no DB, easiest to write.
5. Add the `JwtPayload` interface (DI category) before writing any more tests — it makes all fixtures consistent.

---

## 7. Database & ORM (MEDIUM-HIGH)

Three rules: `db-use-transactions`, `db-avoid-n-plus-one`, `db-use-migrations`

---

### `db-use-migrations` — MISSING + HIDDEN BUG in `synchronize`

**No migrations exist.** No `src/migrations/` directory, no `data-source.ts` CLI config, no migration-related npm scripts. The `database.config.ts` has the migration options commented out:

```typescript
// migrations: [__dirname + '/../migrations/*{.ts,.js}'],
```

The schema is managed entirely by `synchronize`, controlled via `DB_SYNC` env var.

**Hidden bug: `DB_SYNC=false` silently enables synchronize**

```typescript
// database.config.ts:19
synchronize: config.get<boolean>('DB_SYNC') || false,
```

`ConfigModule` reads `.env` values as strings. `config.get<boolean>('DB_SYNC')` returns the string `'false'` (not the boolean `false`) when `DB_SYNC=false` is set. The `<boolean>` generic is a TypeScript type hint — it does not perform runtime coercion.

Result: `'false' || false` evaluates to `'false'` (a truthy non-empty string), so `synchronize` is effectively `true` even when `DB_SYNC=false`. **If you believe synchronize is off in production, it may not be.**

Fix:

```typescript
synchronize: config.get('DB_SYNC') === 'true',
```

This correctly returns `true` only when the env var is literally the string `'true'`.

**Why migrations matter:** `synchronize: true` in production can silently drop columns on rename, cause data loss during concurrent deploys, and is explicitly warned against by TypeORM. The standard path for this project:

```bash
# 1. Add a standalone DataSource for the CLI
# src/data-source.ts
import { DataSource } from 'typeorm';
import * as dotenv from 'dotenv';
dotenv.config();

export default new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST,
  // ... same as databaseConfig but without NestJS DI
  entities: ['src/**/*.entity.ts'],
  migrations: ['src/migrations/*.ts'],
});

# 2. Add scripts to package.json
"migration:generate": "typeorm-ts-node-commonjs migration:generate -d src/data-source.ts",
"migration:run":      "typeorm-ts-node-commonjs migration:run -d src/data-source.ts",
"migration:revert":   "typeorm-ts-node-commonjs migration:revert -d src/data-source.ts",

# 3. Generate from current entity state
npm run migration:generate -- src/migrations/InitialSchema
```

---

### `db-use-transactions` — MISSING on two multi-step writes

No `QueryRunner`, `EntityManager` transaction, or `DataSource.transaction()` call exists anywhere.

**Case 1: `UsersService.create()` — check-then-insert race condition**

```typescript
// users.service.ts:26
const exists = await this.usersRepository.findOneBy([
  { email: createUserDto.email },
  { username: createUserDto.username },
]);
if (exists) throw new ConflictException('...');

// ← another request can register with the same email here
const user = this.usersRepository.create({ ... });
await this.usersRepository.save(user); // may throw QueryFailedError (23505)
```

Two concurrent registrations with the same email can both pass the `findOneBy` check before either `save()` runs. The DB `@Unique` constraint is the real safety net here — but without a caught `QueryFailedError` (23505), users see a raw 500 instead of a 409. The `GlobalExceptionFilter` from the Error Handling category catches this at the filter level, but wrapping in a transaction with proper isolation makes the intent explicit and is safer:

```typescript
async create(dto: CreateUserDto, currentUser: any) {
  return this.dataSource.transaction(async (manager) => {
    const exists = await manager.findOneBy(User, [
      { email: dto.email }, { username: dto.username },
    ]);
    if (exists) throw new ConflictException('Email or username already exists');

    const user = manager.create(User, { ...dto, roles, password: hashed });
    return manager.save(user);
  });
}
```

Inject `DataSource` in the constructor alongside the repository.

**Case 2: `BookmarksService.save()` — photo lookup then bookmark insert**

```typescript
// bookmarks.service.ts:21
const photo = await this.photosRepository.findOne({ where: { id: photoId }, ... });
if (!photo) throw new NotFoundException(...);

const existing = await this.bookmarksRepository.findOne({ where: { photoId, userId } });
if (existing) throw new ConflictException(...);

const bookmark = this.bookmarksRepository.create({ photoId, userId: user.userId });
await this.bookmarksRepository.save(bookmark);
```

Three separate queries, no transaction. If the photo is soft-deleted between the `findOne` and the `save`, the bookmark is created pointing to a deleted photo. Low probability but possible under concurrent requests. Wrapping in a `READ COMMITTED` transaction (TypeORM default) is the minimal fix.

**Case 3: Seed script — TRUNCATE without a wrapping transaction**

```typescript
// scripts/seed.ts:31
await dataSource.query('TRUNCATE TABLE "photo" RESTART IDENTITY CASCADE');
await dataSource.query('TRUNCATE TABLE "user" RESTART IDENTITY CASCADE');
// ← if seeding fails here, users are gone but photos table may be in partial state
```

If photo seeding fails partway through, the database is left with wiped users and partial photo data. Wrap the entire seed in a transaction:

```typescript
await dataSource.transaction(async (manager) => {
  await manager.query('TRUNCATE TABLE "photo" RESTART IDENTITY CASCADE');
  await manager.query('TRUNCATE TABLE "user" RESTART IDENTITY CASCADE');
  // ... all saves
});
```

---

### `db-avoid-n-plus-one` — REINFORCED FROM PERFORMANCE CATEGORY

Already covered in detail under `perf-optimize-database`. Key points from the DB lens:

**Over-fetching full entities when partial data suffices:**

`findAll()` in `UsersService` and `PhotosService` loads full entities (all columns) but the response DTOs only expose a subset. For example `AuthorDto` needs only `id`, `username`, `email`, `avatarUrl` — but the query loads the full `User` row including `roles`, `isActive`, `version`, `updatedAt`. At scale, add `select` to limit columns:

```typescript
this.photosRepository.find({
  select: {
    id: true, title: true, url: true, isPublished: true, createdAt: true,
    author: { id: true, username: true, email: true, avatarUrl: true },
  },
  // ...
});
```

**`autoLoadEntities: true` + explicit entities array — redundant:**

```typescript
// database.config.ts
entities: [Photo, User, Comment, Like, Bookmark], // explicit list
autoLoadEntities: true,                            // also scans for forFeature() registrations
```

Both are set. `autoLoadEntities: true` picks up everything registered via `TypeOrmModule.forFeature()`, making the explicit `entities` array redundant (and a maintenance burden — it must be updated when new entities are added). Remove the explicit `entities` array and rely on `autoLoadEntities` alone:

```typescript
autoLoadEntities: true,
// entities: [...] — remove
```

---

### Database & ORM Summary

| Rule | Status | Priority |
|------|--------|----------|
| `db-use-migrations` | **Missing** + `synchronize` bug makes `DB_SYNC=false` ineffective | Critical |
| `db-use-transactions` | Missing on `create()`, `save()`, and seed script | Medium |
| `db-avoid-n-plus-one` | Covered in Performance; over-fetching columns also noted | Medium |

**Fix in priority order:**
1. **Immediately:** Fix `synchronize: config.get('DB_SYNC') === 'true'` — one character change, prevents accidental schema sync in production.
2. **Soon:** Add `src/data-source.ts` + migration scripts. Run `migration:generate` to snapshot the current schema. Switch `DB_SYNC=false` from this point forward.
3. **Medium:** Wrap `UsersService.create()` in a transaction; add `GlobalExceptionFilter` (from Error Handling) to handle the 23505 race gracefully in the meantime.
4. **Cleanup:** Remove explicit `entities` array from `database.config.ts`, rely on `autoLoadEntities`.

---

## 8. API Design (MEDIUM)

Four rules: `api-use-dto-serialization`, `api-use-interceptors`, `api-versioning`, `api-use-pipes`

---

### `api-use-pipes` — PARTIAL: `+id` coercion instead of `ParseIntPipe`

`ParseIntPipe` is used correctly and consistently in `CommentsController`, `LikesController`, and `BookmarksController`. But `PhotosController` and `UsersController` use manual `+id` string coercion:

```typescript
// photos.controller.ts:73
findOne(@Param('id') id: string, @CurrentUser() user: any) {
    return this.photosService.findOne(+id, user); // ← string coercion
}

// users.controller.ts:55
findOne(@Param('id') id: string) {
    return this.usersService.findOne(+id); // ← string coercion
}
```

`+'abc'` and `+''` both produce `NaN`, which then flows into the service as `NaN`. TypeORM's `findOneBy({ id: NaN })` silently returns `null`, which throws `NotFoundException('User #NaN not found')` — a confusing message. `ParseIntPipe` rejects non-numeric values with a proper 400 before the service is called:

```typescript
// correct — consistent with CommentsController
findOne(@Param('id', ParseIntPipe) id: number) {
    return this.photosService.findOne(id, user);
}
```

Affects: all `:id` params in `PhotosController` (`findOne`, `update`, `remove`) and `UsersController` (`findOne`, `update`, `remove`).

---

### `api-use-dto-serialization` — INCONSISTENT across services

`plainToInstance(ResponseDto, ...)` is applied correctly in some methods but raw entities leak through in others. The codebase has two patterns in use simultaneously:

**Pattern A — correct (used in photo/bookmark/comment list methods):**
```typescript
return plainToInstance(PhotoResponseDto, enriched, { excludeExtraneousValues: true });
```

**Pattern B — raw entity returned (used in several methods):**
```typescript
// photos.service.ts:55 — create() returns raw Photo
return this.photosRepository.save(photo);

// photos.service.ts:114 — update() returns raw Photo
return await this.photosRepository.save(photo);

// comments.service.ts:28 — create() returns raw Comment entity
return this.commentsRepository.save(comment);

// users.service.ts:44 — create() strips password manually, not via DTO
const { password, ...result } = await this.usersRepository.save(user);
```

**What leaks from raw entities:**
- `Photo`: `version`, `updatedAt`, `deletedAt` exposed on `create()` and `update()` responses
- `Comment`: `photo`, `photoId` relation fields exposed on `create()`/`update()` — `photo` is not loaded so it's `undefined`, but the key is still present
- `User`: `version`, `updatedAt`, `deletedAt`, `avatarUrl`, `bio` all returned from `findAll()` and `findOne()` without filtering — no `UserResponseDto` exists

**Missing `UserResponseDto`:** documented in `CLAUDE.md` but never implemented. `GET /users`, `GET /users/:id`, `GET /users/me` all return the raw `User` entity. While `password` is excluded by `select: false`, internal fields like `version` (optimistic lock counter) and `deletedAt` are visible to clients:

```typescript
// src/users/dto/user-response.dto.ts  — does not exist yet
export class UserResponseDto {
  @Expose() id: number;
  @Expose() email: string;
  @Expose() username: string;
  @Expose() roles: Role[];
  @Expose() isActive: boolean;
  @Expose() avatarUrl: string | null;
  @Expose() bio: string | null;
  @Expose() createdAt: Date;
}
```

Apply via `plainToInstance(UserResponseDto, user, { excludeExtraneousValues: true })` in `UsersService`.

---

### `api-use-interceptors` — MISSING: serialization in the wrong layer

No custom interceptors exist. The `plainToInstance()` calls live inside **service methods** rather than in an interceptor or controller layer. This is an architectural concern: services are supposed to return domain objects; the serialization/presentation layer belongs in controllers or a global interceptor.

The standard NestJS approach is `ClassSerializerInterceptor` applied globally, which automatically runs `plainToInstance` on every response based on the controller's return type annotation. However, the `excludeExtraneousValues: true` option is not the default — you'd need `@SerializeOptions({ excludeExtraneousValues: true })` on every controller or globally.

**Pragmatic assessment:** the current `plainToInstance()` in services works and is explicit. The downside is that service methods can no longer return raw entities for use in other services without double-serialization risk. For this codebase, the bigger gain is consistency (fixing the raw-entity leaks above) rather than moving serialization to interceptors. A global `ClassSerializerInterceptor` would be the correct long-term architecture, but it's not the highest-priority fix here.

**One interceptor that *is* worth adding immediately — request logging:**

```typescript
// src/common/interceptors/logging.interceptor.ts
@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const req = context.switchToHttp().getRequest();
    const { method, url } = req;
    const start = Date.now();

    return next.handle().pipe(
      tap(() => this.logger.log(`${method} ${url} — ${Date.now() - start}ms`)),
    );
  }
}
```

Register globally in `main.ts`:
```typescript
app.useGlobalInterceptors(new LoggingInterceptor());
```

This replaces the `console.log` in `PhotosController` (Security category) and gives you latency visibility on every endpoint in production.

---

### `api-versioning` — NOT IMPLEMENTED (acceptable for now)

No URI versioning (`/v1/`), header versioning, or NestJS `enableVersioning()` in `main.ts`. The app has a connected frontend deployed at `nest-photos-frontend.vercel.app` — any breaking API change today requires coordinating both deployments simultaneously.

NestJS has built-in versioning support:

```typescript
// main.ts
app.enableVersioning({ type: VersioningType.URI }); // adds /v1/ prefix

// controller
@Controller({ version: '1', path: 'photos' }) // GET /v1/photos
```

**Honest assessment:** versioning adds overhead for a solo/small-team project with a single frontend. The correct trigger to add it is the first time you need to make a breaking change to an endpoint that the frontend is actively using. Document it as a known gap rather than implementing it preemptively.

---

### API Design Summary

| Rule | Status | Priority |
|------|--------|----------|
| `api-use-pipes` | Partial — `+id` coercion in Photos/Users controllers | Medium |
| `api-use-dto-serialization` | Inconsistent — raw entities leak from `create()`/`update()` + no `UserResponseDto` | Medium |
| `api-use-interceptors` | Missing — `plainToInstance` in services; no logging interceptor | Medium |
| `api-versioning` | Not implemented — acceptable to defer | Low |

**Fix in priority order:**
1. **Easy:** Replace `+id` with `ParseIntPipe` in `PhotosController` and `UsersController` — three lines per controller.
2. **Medium:** Create `UserResponseDto` and apply `plainToInstance` in `UsersService.findAll()`, `findOne()`, `getPublicProfile()`.
3. **Medium:** Apply `plainToInstance(PhotoResponseDto, ...)` to `PhotosService.create()` and `update()` — currently return raw entities.
4. **Medium:** Add `LoggingInterceptor` globally — replaces the `console.log` debug artifact and gives production latency visibility.
5. **Defer:** API versioning — add when the first breaking change is required.

---

## 9. Microservices (MEDIUM)

Three rules: `micro-use-patterns`, `micro-use-health-checks`, `micro-use-queues`

---

### `micro-use-patterns` — N/A

This is a monolith deployed as a Vercel serverless function. No `@nestjs/microservices`, no message brokers, no `@MessagePattern` or `@EventPattern` decorators exist. Not applicable at the current architecture.

**When this becomes relevant:** if the app scales to need separate deployments for, say, a notifications service or an image processing worker, extract those into NestJS microservices using the TCP or Redis transport. The event-driven foundation recommended in `arch-use-events` is the natural bridge to that migration.

---

### `micro-use-health-checks` — MISSING (notable for Vercel)

No `@nestjs/terminus` health endpoint exists. The root `GET /` returns `"Hello World!"` — it is reachable but does not verify:
- Database connectivity
- Any downstream dependency status

On Vercel serverless this matters less than in a Kubernetes deployment (no readiness probe), but a health check endpoint is still useful for:
- Manual deployment verification
- Uptime monitoring services (UptimeRobot, Checkly)
- The frontend's ability to detect backend outages early

Minimal implementation:

```bash
npm install @nestjs/terminus
```

```typescript
// src/health/health.module.ts
@Module({
  imports: [TerminusModule, TypeOrmModule],
  controllers: [HealthController],
})
export class HealthModule {}

// src/health/health.controller.ts
@Controller('health')
export class HealthController {
  constructor(
    private health: HealthCheckService,
    private db: TypeOrmHealthIndicator,
  ) {}

  @Get()
  @HealthCheck()
  check() {
    return this.health.check([
      () => this.db.pingCheck('database'),
    ]);
  }
}
```

`GET /health` returns `{ status: 'ok', info: { database: { status: 'up' } } }` or 503 if the DB is unreachable. Wire it into your uptime monitor at the Vercel deployment URL.

---

### `micro-use-queues` — N/A (acknowledge the gap)

No queue/worker infrastructure (`@nestjs/bull`, BullMQ, etc.). Currently all operations are synchronous and in-process.

**Operations that would benefit from a queue at scale:**
- Email notifications on new like/comment
- Image processing or thumbnail generation on photo upload
- Analytics event batching

On Vercel serverless, long-running jobs in the request lifecycle risk timeout (default 10s on Hobby tier). If these features are added, they must go through a queue. BullMQ with Redis (or Vercel-compatible alternatives like Inngest or Trigger.dev) are the standard options.

For now: not applicable and not blocking anything. Document as a future consideration when notification features are introduced.

---

### Microservices Summary

| Rule | Status | Notes |
|------|--------|-------|
| `micro-use-patterns` | N/A — monolith, no microservices needed now | — |
| `micro-use-health-checks` | Missing — low complexity, valuable for monitoring | Low |
| `micro-use-queues` | N/A — no async jobs yet | — |

**Only actionable item:** add `@nestjs/terminus` health endpoint. One module, one controller, wires into uptime monitoring. Zero architectural cost.

---

## 10. DevOps & Deployment (LOW-MEDIUM)

Three rules: `devops-use-config-module`, `devops-use-logging`, `devops-graceful-shutdown`

---

### `devops-use-config-module` — MOSTLY PASS, two gaps

`ConfigModule.forRoot({ isGlobal: true })` is correctly set up in `AppModule`. `ConfigService` is injected in `DatabaseModule` and `AuthModule` via `useFactory`. This is the right pattern.

**Gap 1: No config validation schema**

Environment variables are read directly with no startup validation. If `JWT_SECRET`, `DB_HOST`, or `DB_PASSWORD` are absent, the app starts silently and fails at runtime (often with confusing errors). Add a Joi or `class-validator` validation schema:

```bash
npm install joi
```

```typescript
// app.module.ts
import * as Joi from 'joi';

ConfigModule.forRoot({
  isGlobal: true,
  validationSchema: Joi.object({
    NODE_ENV:    Joi.string().valid('development', 'production', 'test').default('development'),
    PORT:        Joi.number().default(3000),
    JWT_SECRET:  Joi.string().min(32).required(),
    DB_HOST:     Joi.string().required(),
    DB_PORT:     Joi.number().default(5432),
    DB_USERNAME: Joi.string().required(),
    DB_PASSWORD: Joi.string().required(),
    DB_NAME:     Joi.string().required(),
    DB_SYNC:     Joi.string().valid('true', 'false').default('false'),
  }),
  validationOptions: { abortEarly: false }, // report all missing vars at once
}),
```

Now a missing `JWT_SECRET` throws at startup with a clear message instead of a cryptic runtime failure.

**Gap 2: `database.config.ts` uses `config.get()` without `getOrThrow()` for required vars**

```typescript
host: config.get<string>('DB_HOST'),     // undefined if missing
password: config.get<string>('DB_PASSWORD'), // undefined if missing
```

With Joi validation (Gap 1) this is mitigated — invalid config is caught before any `config.get()` call. Without it, TypeORM silently tries to connect with `undefined` credentials. Adding the Joi schema makes this a non-issue; alternatively switch critical vars to `config.getOrThrow()` (matches the pattern already used in `JwtStrategy`).

---

### `devops-use-logging` — MISSING: no structured logging

No NestJS `Logger` is used in any service, controller, or guard. The only logging in the codebase is:
- `console.log('incoming body:', createPhotoDto)` — debug artifact in `PhotosController`
- `console.log('✅ Connected...', ...)` — in the seed script
- TypeORM's `logging: true` — SQL query logging to stdout unconditionally

In production on Vercel, `console.log` output appears in function logs but is unstructured — no timestamps, no log levels, no request correlation. This makes debugging production issues significantly harder.

**Minimum viable structured logging — NestJS built-in `Logger`:**

```typescript
// Replace console.log everywhere with contextual Logger instances
// services:
@Injectable()
export class PhotosService {
  private readonly logger = new Logger(PhotosService.name);

  async create(dto: CreatePhotoDto, author: JwtPayload) {
    this.logger.log(`Creating photo for user ${author.userId}`);
    // ...
  }
}

// auth:
async validateUser(email: string, password: string) {
  // ...
  this.logger.warn(`Failed login attempt for ${email}`); // on null return
}
```

NestJS's `Logger` emits `[PhotosService] Creating photo...` with a timestamp prefix automatically. No extra dependencies.

**Production upgrade path** — swap to `pino` for JSON-structured logs:

```bash
npm install nestjs-pino pino-http
```

```typescript
// main.ts
import { Logger } from 'nestjs-pino';
app = await NestFactory.create(AppModule, { bufferLogs: true });
app.useLogger(app.get(Logger));
```

Pino emits JSON (`{"level":"info","msg":"...","time":1234567890}`), which Vercel's log aggregator and any downstream log service (Datadog, Logtail, Axiom) can parse and index. Especially valuable for correlating failed requests across cold starts.

**Specifically log these events at minimum:**
- Failed login attempts (email + timestamp, never password)
- Role escalation attempts (non-admin trying to set roles)
- Any 5xx error from `GlobalExceptionFilter`
- DB query errors

---

### `devops-graceful-shutdown` — N/A FOR SERVERLESS, note for local dev

`app.enableShutdownHooks()` and `SIGTERM` handling are standard for long-lived NestJS processes (Docker, PM2, Kubernetes). They allow in-flight requests to complete and connections to drain before the process exits.

**On Vercel serverless:** each function invocation is stateless. There is no persistent process to shut down gracefully — Vercel freezes and thaws the container between requests. Graceful shutdown does not apply.

**For local development (`npm run start:dev`):** the app does listen on a port and would benefit from shutdown hooks, but HMR restarts are fast enough that this is never a practical concern during development.

```typescript
// If you ever deploy to a long-lived process (Railway, Render, VPS):
const app = await NestFactory.create(AppModule);
app.enableShutdownHooks(); // listens for SIGTERM/SIGINT
await app.listen(3000);
```

Keep this in mind if the hosting strategy changes away from Vercel serverless.

---

### DevOps & Deployment Summary

| Rule | Status | Priority |
|------|--------|----------|
| `devops-use-config-module` | Partial — no startup validation schema; some `config.get()` unsafe | Medium |
| `devops-use-logging` | Missing — no structured logging, debug `console.log` in prod | Medium |
| `devops-graceful-shutdown` | N/A — serverless deployment | — |

**Fix in priority order:**
1. **Medium:** Add Joi validation schema to `ConfigModule.forRoot()` — catches missing env vars at startup instead of runtime. Covers the `synchronize` bug (DB category) and the `JWT_SECRET` inconsistency (Security category) at the configuration layer.
2. **Medium:** Add `Logger` instances to `AuthService` (failed logins), `GlobalExceptionFilter` (all 5xx), and remove `console.log` from `PhotosController`. Upgrade to `nestjs-pino` when ready for production-grade log aggregation.

---

## Master Fix Priority List

Consolidated across all 10 categories, ordered by severity:

### Critical (live bugs / data loss risk)
| # | Fix | Category |
|---|-----|----------|
| 1 | `DELETE /comments/:id/hard` missing `@Roles(Role.ADMIN)` — any user can hard-delete | Security |
| 2 | `AuthService.validateUser()` — unknown email returns 404 (should be 401); user enumeration | Error Handling |
| 3 | `synchronize: config.get('DB_SYNC') === 'true'` — current code makes `DB_SYNC=false` silently enable sync | Database |
| 4 | `isActive` not checked during login — deactivated users can still authenticate | Security |

### High (significant risk / blocking issues)
| # | Fix | Category |
|---|-----|----------|
| 5 | Add `GlobalExceptionFilter` — TypeORM errors surface as raw 500s; no structured error logging | Error Handling |
| 6 | Create `JwtPayload` interface — replaces `user: any` across 5+ services | DI |
| 7 | Add `@nestjs/throttler` — login endpoint open to brute force | Security |
| 8 | Add `helmet` — missing HTTP security headers | Security |
| 9 | Replace `getDailyStats` loop with single GROUP BY query — 10 remote DB round-trips per admin request | Performance |
| 10 | Batch `enrichPhotos` — 3N DB queries for N photos; add `getLikeCountBatch()` / `getUserLikedBatch()` | Performance |

### Medium (quality / correctness)
| # | Fix | Category |
|---|-----|----------|
| 11 | Add `src/data-source.ts` + migration scripts; turn off `synchronize` permanently | Database |
| 12 | Wrap `UsersService.create()` in a transaction — check-then-insert race condition | Database |
| 13 | Create `UserResponseDto` — raw `User` entity exposes `version`, `deletedAt` | API Design |
| 14 | Apply `plainToInstance` to `PhotosService.create()` and `update()` | API Design |
| 15 | Replace `+id` with `ParseIntPipe` in `PhotosController` + `UsersController` | API Design |
| 16 | Remove `eager: true` from `Photo.comments` entity | Performance |
| 17 | Fix e2e scaffold — `beforeAll` + `afterAll(app.close())` | Testing |
| 18 | Write `AuthService` unit tests — covers the live 404 bug | Testing |
| 19 | Add `LoggingInterceptor` globally; remove `console.log` from `PhotosController` | API Design |
| 20 | Add Joi config validation schema to `ConfigModule.forRoot()` | DevOps |
| 21 | Add `Logger` to `AuthService` (failed logins) and `GlobalExceptionFilter` (5xx) | DevOps |
| 22 | Add `@MaxLength` to `CreatePhotoDto.description` | Security |

### Low / Defer
| # | Fix | Category |
|---|-----|----------|
| 23 | Custom repository layer (`PhotosRepository`, etc.) — improves testability | Architecture |
| 24 | Add `@nestjs/event-emitter` — future-proof for notifications/analytics | Architecture |
| 25 | Add `@nestjs/terminus` health endpoint | Microservices |
| 26 | `config.getOrThrow()` in `database.config.ts` for required DB vars | DevOps |
| 27 | Add `CacheModule` for public endpoints; plan Redis for production | Performance |
| 28 | Add `@Index()` to `photo.isPublished` and `comment.photoId` | Performance |
| 29 | Remove explicit `entities` array from `database.config.ts` | Database |
| 30 | API versioning — defer until first breaking change needed | API Design |
