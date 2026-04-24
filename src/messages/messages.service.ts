import {
    BadRequestException,
    ForbiddenException,
    Injectable,
    Logger,
    NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { ConversationRole } from '../common/enums/conversation-role.enum';
import { ConversationsService } from '../conversations/conversations.service';
import { ChatGateway } from '../gateway/chat.gateway';
import { User } from 'src/users/entities/user.entity';
import type { JwtPayload } from 'src/auth/interfaces/jwt-payload.interface';
import { EditMessageDto } from './dto/edit-message.dto';
import { ListMessagesDto } from './dto/list-messages.dto';
import { SendMessageDto } from './dto/send-message.dto';
import { Message } from './entities/message.entity';

export interface MessagePage {
    data: Message[];
    nextCursor: string | null;
}

@Injectable()
export class MessagesService {
    private readonly logger = new Logger(MessagesService.name);

    constructor(
        @InjectRepository(Message)
        private readonly messageRepository: Repository<Message>,
        private readonly conversationsService: ConversationsService,
        private readonly chatGateway: ChatGateway,
    ) { }

    async send(
        actor: JwtPayload,
        conversationId: string,
        dto: SendMessageDto,
    ): Promise<Message> {
        if (!dto.content && !dto.photoId) {
            throw new BadRequestException('Message must have content or a photo attachment');
        }
        this.logger.debug(
            `[MessagesService:send] Starting with: { conversationId: ${conversationId}, userId: ${actor.userId}, content: "${dto.content?.substring(0, 50) ?? '(photo)'}..." }`,
        );

        // Verify membership
        await this.conversationsService.findOne(actor, conversationId);

        let replyTo: Message | null = null;
        if (dto.replyToMessageId) {
            replyTo = await this.messageRepository.findOne({
                where: {
                    id: dto.replyToMessageId,
                    conversation: { id: conversationId },
                    deletedAt: IsNull(),
                },
            });
            if (!replyTo) {
                throw new BadRequestException(
                    'replyToMessageId does not exist in this conversation',
                );
            }
        }

        const message = this.messageRepository.create({
            conversation: { id: conversationId },
            author: { id: actor.userId } as unknown as User,
            content: dto.content ?? null,
            photoId: dto.photoId ?? null,
            photoUrl: dto.photoUrl ?? null,
            photoTitle: dto.photoTitle ?? null,
            replyTo,
            replyToId: replyTo?.id ?? null,
        });

        await this.messageRepository.save(message);
        this.logger.debug(`[MessagesService:send] Message saved: ${message.id}`);

        // Reload message with all relations populated for socket emission
        const fullMessage = await this.findMessageInConversation(
            message.id,
            conversationId,
        );
        this.logger.debug(
            `[MessagesService:send] Full message loaded with author: ${fullMessage.author?.username}`,
        );

        this.logger.debug('[MessagesService:send] About to call gateway.emitMessageCreated');
        this.chatGateway.emitMessageCreated(conversationId, fullMessage);
        this.logger.debug('[MessagesService:send] Emit called, returning message');

        return fullMessage;
    }

    async list(
        actor: JwtPayload,
        conversationId: string,
        query: ListMessagesDto,
    ): Promise<MessagePage> {
        await this.conversationsService.findOne(actor, conversationId);

        const limit = query.limit ?? 50;

        let cursorCreatedAt: Date | null = null;
        if (query.cursor) {
            const cursorMsg = await this.messageRepository.findOne({
                where: { id: query.cursor },
            });
            if (cursorMsg) {
                cursorCreatedAt = cursorMsg.createdAt;
            }
        }

        const qb = this.messageRepository
            .createQueryBuilder('m')
            .leftJoinAndSelect('m.author', 'author')
            .leftJoinAndSelect('m.replyTo', 'replyTo')
            .leftJoinAndSelect('replyTo.author', 'replyToAuthor')
            .where('m.conversationId = :conversationId', { conversationId })
            .andWhere('m.deletedAt IS NULL')
            .orderBy('m.createdAt', 'DESC')
            .addOrderBy('m.id', 'DESC')
            .take(limit + 1);

        if (cursorCreatedAt) {
            qb.andWhere(
                '(m.createdAt < :cursorDate OR (m.createdAt = :cursorDate AND m.id < :cursorId))',
                { cursorDate: cursorCreatedAt, cursorId: query.cursor },
            );
        }

        const messages = await qb.getMany();

        let nextCursor: string | null = null;
        if (messages.length > limit) {
            messages.pop();
            nextCursor = messages[messages.length - 1].id;
        }

        return { data: messages, nextCursor };
    }

    async edit(
        actor: JwtPayload,
        conversationId: string,
        messageId: string,
        dto: EditMessageDto,
    ): Promise<Message> {
        this.logger.debug(
            `[MessagesService:edit] Starting with: { conversationId: ${conversationId}, messageId: ${messageId}, userId: ${actor.userId} }`,
        );

        const message = await this.findMessageInConversation(
            messageId,
            conversationId,
        );

        if (message.author.id !== actor.userId) {
            throw new ForbiddenException('Only the author can edit this message');
        }

        message.content = dto.content;
        message.editedAt = new Date();

        await this.messageRepository.save(message);
        this.logger.debug(`[MessagesService:edit] Message updated: ${messageId}`);

        // Reload with relations to ensure socket emission has complete data
        const fullMessage = await this.findMessageInConversation(
            messageId,
            conversationId,
        );
        this.logger.debug(
            `[MessagesService:edit] Full message loaded with author: ${fullMessage.author?.username}`,
        );

        this.logger.debug('[MessagesService:edit] About to call gateway.emitMessageUpdated');
        this.chatGateway.emitMessageUpdated(conversationId, fullMessage);
        this.logger.debug('[MessagesService:edit] Emit called, returning message');

        return fullMessage;
    }

    async delete(
        actor: JwtPayload,
        conversationId: string,
        messageId: string,
    ): Promise<void> {
        const message = await this.findMessageInConversation(
            messageId,
            conversationId,
        );

        const actorRole = await this.conversationsService.getParticipantRole(
            actor.userId,
            conversationId,
        );

        const isAuthor = message.author.id === actor.userId;
        const isModerator =
            actorRole === ConversationRole.OWNER ||
            actorRole === ConversationRole.ADMIN;

        if (!isAuthor && !isModerator) {
            throw new ForbiddenException('Not authorized to delete this message');
        }

        message.deletedAt = new Date();
        await this.messageRepository.save(message);
        this.chatGateway.emitMessageDeleted(conversationId, { messageId });
    }

    private async findMessageInConversation(
        messageId: string,
        conversationId: string,
    ): Promise<Message> {
        const message = await this.messageRepository.findOne({
            where: {
                id: messageId,
                conversation: { id: conversationId },
                deletedAt: IsNull(),
            },
            relations: ['conversation', 'author', 'replyTo', 'replyTo.author'],
        });

        if (!message) {
            throw new NotFoundException('Message not found');
        }
        return message;
    }
}
