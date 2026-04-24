import { IsEnum } from 'class-validator';
import { ConversationRole } from 'src/common/enums/conversation-role.enum';

export class UpdateParticipantRoleDto {
  @IsEnum([ConversationRole.ADMIN, ConversationRole.MEMBER])
  role: ConversationRole.ADMIN | ConversationRole.MEMBER;
}
