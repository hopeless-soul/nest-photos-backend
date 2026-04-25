import { Expose } from 'class-transformer';

export class UserSearchResponseDto {
  @Expose() id: string;
  @Expose() username: string;
  @Expose() avatarUrl: string | null;
  @Expose() bio: string | null;
  @Expose() postCount: number;
}
