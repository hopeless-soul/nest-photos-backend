import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  VersionColumn,
} from 'typeorm';
import { Conversation } from 'src/conversations/entities/conversation.entity';
import { User } from 'src/users/entities/user.entity';
import { MessageType } from 'src/common/enums/message-type.enum';
import { SystemEvent } from 'src/common/enums/system-event.enum';
import type { SystemEventData } from 'src/messages/types/system-event-data.types';

@Entity('messages')
export class Message {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Conversation, (c) => c.messages, { onDelete: 'CASCADE' })
  @Index()
  conversation: Conversation;

  @ManyToOne(() => User, (u) => u.messages, { onDelete: 'CASCADE' })
  @Index()
  author: User;

  @Column({ type: 'enum', enum: MessageType, default: MessageType.USER })
  type: MessageType;

  @Column({ type: 'enum', enum: SystemEvent, nullable: true, default: null })
  systemEvent: SystemEvent | null;

  @Column({ type: 'jsonb', nullable: true, default: null })
  eventData: SystemEventData;

  @Column({ type: 'text', nullable: true })
  content: string | null;

  @Column({ type: 'varchar', nullable: true })
  photoId: string | null;

  @Column({ type: 'varchar', nullable: true })
  photoUrl: string | null;

  @Column({ type: 'varchar', nullable: true })
  photoTitle: string | null;

  @ManyToOne(() => Message, { nullable: true, onDelete: 'SET NULL' })
  replyTo: Message | null;

  @Column({ type: 'varchar', nullable: true })
  replyToId: string | null;

  @Column({ type: 'timestamp', nullable: true })
  editedAt: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  deletedAt: Date | null;

  @CreateDateColumn()
  @Index()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @VersionColumn()
  version: number;

  /**
   * Virtual getter for conversationId (derived from conversation relation)
   * Used for socket.io serialization
   */
  get conversationId(): string | undefined {
    return this.conversation?.id;
  }

  /**
   * Virtual getter for authorId (derived from author relation)
   * Used for socket.io serialization
   */
  get authorId(): string | undefined {
    return this.author?.id;
  }
}
