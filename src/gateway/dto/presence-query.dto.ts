import { IsArray, IsOptional, IsString } from 'class-validator';

/**
 * DTO for presence:query socket event
 * Requests current online/offline status of users
 */
export class PresenceQueryDto {
  /**
   * Optional: filter to specific users by ID
   * If omitted, returns ALL users' presence
   */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  userIds?: string[];
}
