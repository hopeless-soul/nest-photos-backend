import {
    BadRequestException,
    ConflictException,
    ForbiddenException,
    Injectable,
    Logger,
    NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { ChatGateway } from '../gateway/chat.gateway';
import { ConversationRole } from '../common/enums/conversation-role.enum';
import { ConversationType } from '../common/enums/conversation-type.enum';
import { MessageType } from '../common/enums/message-type.enum';
import { SystemEvent } from '../common/enums/system-event.enum';
import type { SystemEventData } from '../messages/types/system-event-data.types';
import { User } from 'src/users/entities/user.entity';
import { Role } from 'src/users/enums/role.enum';
import { Message } from 'src/messages/entities/message.entity';
import type { JwtPayload } from 'src/auth/interfaces/jwt-payload.interface';
import { CreateConversationDto } from './dto/create-conversation.dto';
import { InviteParticipantsDto } from './dto/invite-participants.dto';
import { UpdateConversationDto } from './dto/update-conversation.dto';
import { ConversationParties } from './entities/conversation-parties.entity';
import { Conversation } from './entities/conversation.entity';

@Injectable()
export class ConversationsService {
    private readonly logger = new Logger(ConversationsService.name);

    constructor(
        @InjectRepository(Conversation)
        private readonly conversationRepository: Repository<Conversation>,
        @InjectRepository(ConversationParties)
        private readonly participantRepository: Repository<ConversationParties>,
        @InjectRepository(User)
        private readonly userRepository: Repository<User>,
        @InjectRepository(Message)
        private readonly messageRepository: Repository<Message>,
        private readonly dataSource: DataSource,
        private readonly chatGateway: ChatGateway,
    ) { }

    async create(actor: JwtPayload, dto: CreateConversationDto): Promise<Conversation> {
        if (dto.type === ConversationType.DIRECT) {
            return this.createDirect(actor, dto.targetUserId!);
        }
        return this.createGroup(actor, dto);
    }

    private async createDirect(
        actor: JwtPayload,
        targetUserId: string,
    ): Promise<Conversation> {
        if (actor.userId === targetUserId) {
            throw new BadRequestException(
                'Cannot create a direct conversation with yourself',
            );
        }

        const target = await this.userRepository.findOne({
            where: { id: targetUserId },
        });
        if (!target) throw new NotFoundException('Target user not found');

        // Check for existing direct conversation between the pair
        const existing = await this.dataSource
            .createQueryBuilder(Conversation, 'c')
            .innerJoin('c.participants', 'p1', 'p1.userId = :actorId', {
                actorId: actor.userId,
            })
            .innerJoin('c.participants', 'p2', 'p2.userId = :targetId', {
                targetId: targetUserId,
            })
            .where('c.type = :type', { type: ConversationType.DIRECT })
            .getOne();

        if (existing) {
            // throw new ConflictException(
            //     'A direct conversation with this user already exists',
            // );
            return this.findOne(actor, existing.id);
        }

        const savedId = await this.dataSource.transaction(async (manager) => {
            const conversation = manager.create(Conversation, {
                type: ConversationType.DIRECT,
            });
            const saved = await manager.save(conversation);

            await manager.save(ConversationParties, [
                { conversation: saved, user: { id: actor.userId } as User, role: ConversationRole.MEMBER },
                { conversation: saved, user: target, role: ConversationRole.MEMBER },
            ]);

            return saved.id;
        });

        return this.findOne(actor, savedId);
    }

    private async createGroup(
        actor: JwtPayload,
        dto: CreateConversationDto,
    ): Promise<Conversation> {
        const participantIds = dto.participants ?? [];
        const allIds = [...new Set([actor.userId, ...participantIds])];

        const users = await this.userRepository.find({ where: { id: In(allIds) } });
        if (users.length !== allIds.length) {
            throw new NotFoundException('One or more participant users not found');
        }

        const savedId = await this.dataSource.transaction(async (manager) => {
            const conversation = manager.create(Conversation, {
                type: ConversationType.GROUP,
                name: dto.name ?? null,
                avatar: dto.avatar ?? null,
                description: dto.description ?? null,
            });
            const saved = await manager.save(conversation);

            const memberships = users.map((u) =>
                manager.create(ConversationParties, {
                    conversation: saved,
                    user: u,
                    role: u.id === actor.userId ? ConversationRole.OWNER : ConversationRole.MEMBER,
                }),
            );
            await manager.save(memberships);

            return saved.id;
        });

        return this.findOne(actor, savedId);
    }

    async findAllForUser(actor: JwtPayload): Promise<Conversation[]> {
        return this.conversationRepository
            .createQueryBuilder('c')
            .innerJoin('c.participants', 'p', 'p.userId = :userId', {
                userId: actor.userId,
            })
            .leftJoinAndSelect('c.participants', 'allP')
            .leftJoinAndSelect('allP.user', 'u')
            .orderBy('c.updatedAt', 'DESC')
            .getMany();
    }

    async findOne(actor: JwtPayload, conversationId: string): Promise<Conversation> {
        const conversation = await this.conversationRepository
            .createQueryBuilder('c')
            .innerJoin('c.participants', 'p', 'p.userId = :userId', {
                userId: actor.userId,
            })
            .leftJoinAndSelect('c.participants', 'allP')
            .leftJoinAndSelect('allP.user', 'u')
            .where('c.id = :id', { id: conversationId })
            .getOne();

        if (!conversation) {
            throw new NotFoundException('Conversation not found or access denied');
        }
        return conversation;
    }

    async update(
        actor: JwtPayload,
        conversationId: string,
        dto: UpdateConversationDto,
    ): Promise<Conversation> {
        const conversation = await this.findOne(actor, conversationId);

        if (conversation.type !== ConversationType.GROUP) {
            throw new BadRequestException(
                'Only group conversations can be updated',
            );
        }

        const membership = await this.participantRepository.findOne({
            where: { conversation: { id: conversationId }, user: { id: actor.userId } },
        });

        if (
            !membership ||
            (membership.role !== ConversationRole.OWNER &&
                membership.role !== ConversationRole.ADMIN)
        ) {
            throw new ForbiddenException(
                'Only OWNER or ADMIN can update conversation properties',
            );
        }

        const oldName = conversation.name;
        const oldAvatar = conversation.avatar;

        if (dto.name !== undefined) conversation.name = dto.name;
        if (dto.avatar !== undefined) conversation.avatar = dto.avatar;
        if (dto.description !== undefined) conversation.description = dto.description;

        const saved = await this.conversationRepository.save(conversation);

        if (dto.name !== undefined && dto.name !== oldName) {
            await this.createSystemMessage(
                conversationId,
                actor.userId,
                SystemEvent.CONVERSATION_RENAMED,
                { from: oldName ?? '', to: dto.name },
            );
        }
        if (dto.avatar !== undefined && dto.avatar !== oldAvatar) {
            await this.createSystemMessage(
                conversationId,
                actor.userId,
                SystemEvent.CONVERSATION_AVATAR_CHANGED,
                { from: oldAvatar ?? '', to: dto.avatar },
            );
        }

        return saved;
    }

    async inviteParticipants(
        actor: JwtPayload,
        conversationId: string,
        dto: InviteParticipantsDto,
    ): Promise<ConversationParties[]> {
        this.logger.debug(
            `[ConversationsService:inviteParticipants] Starting with: { conversationId: ${conversationId}, userIds: [${dto.userIds.join(', ')}] }`,
        );

        const conversation = await this.findOne(actor, conversationId);

        if (conversation.type !== ConversationType.GROUP) {
            throw new BadRequestException(
                'Cannot add participants to a direct conversation',
            );
        }

        const membership = await this.participantRepository.findOne({
            where: { conversation: { id: conversationId }, user: { id: actor.userId } },
        });

        if (
            !membership ||
            (membership.role !== ConversationRole.OWNER &&
                membership.role !== ConversationRole.ADMIN)
        ) {
            throw new ForbiddenException('Only OWNER or ADMIN can invite participants');
        }

        const newUsers = await this.userRepository.find({ where: { id: In(dto.userIds) } });
        if (newUsers.length !== dto.userIds.length) {
            throw new NotFoundException('One or more users not found');
        }

        const created: ConversationParties[] = [];
        for (const user of newUsers) {
            const exists = await this.participantRepository.findOne({
                where: { conversation: { id: conversationId }, user: { id: user.id } },
            });
            if (!exists) {
                const p = this.participantRepository.create({
                    conversation,
                    user,
                    role: ConversationRole.MEMBER,
                });
                const saved = await this.participantRepository.save(p);

                // Reload participant with user relation to ensure complete data for socket
                const fullParticipant = await this.participantRepository.findOne({
                    where: { id: saved.id },
                    relations: ['user', 'conversation'],
                });

                if (fullParticipant) {
                    const participantPayload = {
                        conversationId,
                        userId: fullParticipant.user.id,
                        user: fullParticipant.user,
                        role: fullParticipant.role,
                        joinedAt: fullParticipant.joinedAt,
                    };
                    this.logger.debug(
                        `[ConversationsService:inviteParticipants] Emitting participant_added: userId=${fullParticipant.user.id}`,
                    );
                    // Emit socket event with complete participant data
                    this.chatGateway.emitParticipantAdded(conversationId, participantPayload);
                    this.logger.debug(
                        `[ConversationsService:inviteParticipants] Emit called for participant: ${fullParticipant.user.id}`,
                    );
                    created.push(fullParticipant);
                }

                await this.chatGateway.joinUserToConversation(user.id, conversationId);
                await this.createSystemMessage(
                    conversationId,
                    actor.userId,
                    SystemEvent.PARTICIPANT_ADDED,
                    { subject: { id: user.id, username: user.username } },
                );
            }
        }
        return created;
    }

    async removeParticipant(
        actor: JwtPayload,
        conversationId: string,
        targetUserId: string,
    ): Promise<void> {
        const conversation = await this.findOne(actor, conversationId);

        if (conversation.type !== ConversationType.GROUP) {
            throw new BadRequestException(
                'Cannot remove participants from a direct conversation',
            );
        }

        const actorMembership = await this.participantRepository.findOne({
            where: { conversation: { id: conversationId }, user: { id: actor.userId } },
        });

        if (
            !actorMembership ||
            (actorMembership.role !== ConversationRole.OWNER &&
                actorMembership.role !== ConversationRole.ADMIN)
        ) {
            throw new ForbiddenException('Only OWNER or ADMIN can remove participants');
        }

        const targetMembership = await this.participantRepository.findOne({
            where: {
                conversation: { id: conversationId },
                user: { id: targetUserId },
            },
        });

        if (!targetMembership) {
            throw new NotFoundException('Participant not found');
        }

        await this.ensureGroupRemainsManagedAfterRemoval(
            conversationId,
            targetMembership,
        );

        const targetUser = await this.userRepository.findOne({ where: { id: targetUserId } });
        await this.participantRepository.remove(targetMembership);
        this.chatGateway.emitParticipantRemoved(conversationId, { userId: targetUserId, conversationId });
        this.chatGateway.leaveUserFromConversation(targetUserId, conversationId);
        await this.createSystemMessage(
            conversationId,
            actor.userId,
            SystemEvent.PARTICIPANT_REMOVED,
            { subject: { id: targetUserId, username: targetUser?.username ?? targetUserId } },
        );
    }

    async leaveConversation(
        actor: JwtPayload,
        conversationId: string,
    ): Promise<void> {
        const conversation = await this.findOne(actor, conversationId);

        if (conversation.type !== ConversationType.GROUP) {
            throw new BadRequestException(
                'Cannot leave a direct conversation',
            );
        }

        const membership = await this.participantRepository.findOne({
            where: { conversation: { id: conversationId }, user: { id: actor.userId } },
        });

        if (!membership) {
            throw new NotFoundException('You are not a participant');
        }

        await this.ensureGroupRemainsManagedAfterRemoval(conversationId, membership);

        await this.participantRepository.remove(membership);
        // Emit before removing from socket room so the leaving user's own socket receives the event
        this.chatGateway.emitParticipantLeft(conversationId, { userId: actor.userId, conversationId });
        this.chatGateway.leaveUserFromConversation(actor.userId, conversationId);
        // Fire-and-forget — a system message failure must not turn a successful leave into a 500
        this.createSystemMessage(
            conversationId,
            actor.userId,
            SystemEvent.PARTICIPANT_LEFT,
            { subject: { id: actor.userId, username: actor.username } },
        ).catch((err) => this.logger.error(`Failed to create participant_left system message: ${err}`));
    }

    private async createSystemMessage(
        conversationId: string,
        actorId: string,
        systemEvent: SystemEvent,
        eventData: SystemEventData,
    ): Promise<void> {
        const message = this.messageRepository.create({
            conversation: { id: conversationId } as Conversation,
            author: { id: actorId } as User,
            content: '',
            type: MessageType.SYSTEM,
            systemEvent,
            eventData,
        });
        await this.messageRepository.save(message);

        const full = await this.messageRepository.findOne({
            where: { id: message.id },
            relations: ['conversation', 'author', 'replyTo'],
        });
        if (full) {
            this.chatGateway.emitMessageCreated(conversationId, full);
        }
    }

    private async ensureGroupRemainsManagedAfterRemoval(
        conversationId: string,
        leaving: ConversationParties,
    ): Promise<void> {
        if (
            leaving.role !== ConversationRole.OWNER &&
            leaving.role !== ConversationRole.ADMIN
        ) {
            return;
        }

        const remainingManagers = await this.participantRepository.count({
            where: [
                {
                    conversation: { id: conversationId },
                    role: ConversationRole.OWNER,
                },
                {
                    conversation: { id: conversationId },
                    role: ConversationRole.ADMIN,
                },
            ],
        });

        // Subtract the one leaving
        if (remainingManagers <= 1) {
            throw new BadRequestException(
                'Cannot leave or remove the last OWNER/ADMIN. Transfer ownership first.',
            );
        }
    }

    async softDelete(actor: JwtPayload, conversationId: string): Promise<void> {
        const conversation = await this.conversationRepository.findOne({
            where: { id: conversationId },
            relations: { participants: { user: true } },
        });
        if (!conversation) throw new NotFoundException('Conversation not found');

        const isAppAdmin = actor.roles.includes(Role.ADMIN);
        const membership = conversation.participants.find(p => p.user.id === actor.userId);

        if (conversation.type === ConversationType.DIRECT) {
            if (!membership && !isAppAdmin) {
                throw new ForbiddenException('Only conversation participants or admins can delete this conversation');
            }
        } else {
            if (membership?.role !== ConversationRole.OWNER && !isAppAdmin) {
                throw new ForbiddenException('Only the conversation owner or admins can delete this group');
            }
        }

        await this.conversationRepository.softDelete(conversationId);
    }

    async hardDelete(conversationId: string): Promise<void> {
        const exists = await this.conversationRepository.findOne({
            where: { id: conversationId },
            withDeleted: true,
            select: ['id'],
        });
        if (!exists) throw new NotFoundException('Conversation not found');
        // DB-level CASCADE on participants and messages handles related rows
        await this.conversationRepository.delete(conversationId);
    }

    async getParticipantRole(
        userId: string,
        conversationId: string,
    ): Promise<ConversationRole | null> {
        const membership = await this.participantRepository.findOne({
            where: { conversation: { id: conversationId }, user: { id: userId } },
        });
        return membership?.role ?? null;
    }

    async updateParticipantRole(
        actor: JwtPayload,
        conversationId: string,
        targetUserId: string,
        role: ConversationRole.ADMIN | ConversationRole.MEMBER,
    ): Promise<void> {
        const conversation = await this.findOne(actor, conversationId);

        if (conversation.type !== ConversationType.GROUP) {
            throw new BadRequestException('Cannot change roles in a direct conversation');
        }

        const actorMembership = await this.participantRepository.findOne({
            where: { conversation: { id: conversationId }, user: { id: actor.userId } },
        });

        if (!actorMembership || actorMembership.role !== ConversationRole.OWNER) {
            throw new ForbiddenException('Only the OWNER can change participant roles');
        }

        if (actor.userId === targetUserId) {
            throw new BadRequestException('Cannot change your own role');
        }

        const targetMembership = await this.participantRepository.findOne({
            where: { conversation: { id: conversationId }, user: { id: targetUserId } },
        });

        if (!targetMembership) {
            throw new NotFoundException('Participant not found');
        }

        if (targetMembership.role === ConversationRole.OWNER) {
            throw new ForbiddenException('Cannot change the OWNER\'s role');
        }

        targetMembership.role = role;
        await this.participantRepository.save(targetMembership);

        this.chatGateway.emitParticipantRoleChanged(conversationId, {
            conversationId,
            userId: targetUserId,
            role,
        });
    }
}
