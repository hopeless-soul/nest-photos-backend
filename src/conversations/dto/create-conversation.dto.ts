import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  ValidateIf,
} from 'class-validator';
import { ConversationType } from '../../common/enums/conversation-type.enum';

export class CreateConversationDto {
  @IsEnum(ConversationType)
  type: ConversationType;

  // Direct conversation: target user
  @ValidateIf((o) => o.type === ConversationType.DIRECT)
  @IsUUID()
  targetUserId?: string;

  // Group conversation: participants + optional metadata
  @ValidateIf((o) => o.type === ConversationType.GROUP)
  @IsArray()
  @IsUUID('all', { each: true })
  @ArrayMinSize(1)
  participants?: string[];

  @IsOptional()
  @IsString()
  @Length(1, 100)
  name?: string;

  @IsOptional()
  @IsString()
  @Length(0, 500)
  description?: string;

  @IsOptional()
  @IsString()
  avatar?: string;
}
