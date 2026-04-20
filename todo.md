
split `getDailyStats()` @photos {cm:2026-04-20}
# Admin stats (getDailyStats — 10-iteration loop with N+1 queries)
# Register `PhotoStatsService` as an additional provider in `PhotosModule`. 
# The enrichment logic in `enrichPhotos` is also a candidate for a dedicated `PhotoEnrichmentService`, making it independently testable without mocking the full `PhotosService`.

JwtPayload @global @jwtStategy {cm:2026-04-20}
# // photos.service.ts
# async findAll(user: any, query: QueryPhotoDto) { ... }
# async findOne(id: number, user: any) { ... }
# async update(id: number, dto: UpdatePhotoDto, user: any) { ... }
# _
# Fix — define a shared interface once:
# _
# // src/auth/interfaces/jwt-payload.interface.ts
# export interface JwtPayload {
#   userId: number;
#   email: string;
#   username: string;
#   roles: Role[];
# }
# _
# @CurrentUser() decorator should return JwtPayload too:
# // src/auth/decorators/current-user.decorator.ts
# export const CurrentUser = createParamDecorator(
#   (data: unknown, ctx: ExecutionContext): JwtPayload => {
#     const request = ctx.switchToHttp().getRequest();
#     return request.user;
#   },
# );

hard delete is missing Roles decorator @comments {cm:2026-04-20}

login is not checking isActive @auth {cm:2026-04-20}

JWT secret uses `config.get()` instead of `config.getOrThrow()` {cm:2026-04-20}
# jst.strategy.ts:10

`CreatePhotoDto.description` has no `@MaxLength` {cm:2026-04-20}
# create-photo.dto.ts:8

(F) HTTP security headers {cm:2026-04-20}
(F) security-rate-limiting throttler {cm:2026-04-20}

enrich issue (N+1) @photos

(E) `Photo.comments` is eagerly loaded at the entity level

(F) Caching {cm:2026-04-20}

`DB_SYNC=false` silently enables synchronize {cm:2026-04-20}

`UsersService.create()` — check-then-insert race condition @users {cm:2026-04-20}

plainToInstance(ResponseDto, ...) is applied correctly in some methods but raw entities leak through in others. The codebase has two patterns in use simultaneously: