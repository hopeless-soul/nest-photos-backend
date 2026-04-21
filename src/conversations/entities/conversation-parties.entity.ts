import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { ConversationRole } from '../../common/enums/conversation-role.enum';
import { Conversation } from './conversation.entity';
import { User } from '../../users/entities/user.entity';

@Entity('conversation_participants')
@Unique(['conversation', 'user'])
export class ConversationParties {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Conversation, (c) => c.participants, {
    onDelete: 'CASCADE',
  })
  @Index()
  conversation: Conversation;

  @ManyToOne(() => User, (u) => u.participations, { onDelete: 'CASCADE' })
  @Index()
  user: User;

  @Column({
    type: 'enum',
    enum: ConversationRole,
    default: ConversationRole.MEMBER,
  })
  role: ConversationRole;

  @CreateDateColumn()
  joinedAt: Date;
}
