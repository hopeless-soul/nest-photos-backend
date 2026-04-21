import { ArrayMinSize, IsArray, IsUUID } from 'class-validator';

export class InviteParticipantsDto {
  @IsArray()
  @IsUUID('all', { each: true })
  @ArrayMinSize(1)
  userIds: string[];
}
