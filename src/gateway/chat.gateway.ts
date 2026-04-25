import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { instanceToPlain } from 'class-transformer';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  WsException,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { In, Repository } from 'typeorm';
import { ConversationParties } from '../conversations/entities/conversation-parties.entity';
import { Message } from 'src/messages/entities/message.entity';
import { User } from 'src/users/entities/user.entity';
import { PresenceQueryDto } from './dto/presence-query.dto';

interface AuthenticatedSocket extends Socket {
  user?: User;
  /** Stored on connect so handleDisconnect can emit to correct rooms after socket leaves them */
  conversationIds?: string[];
}

@WebSocketGateway({
  cors: {
    origin: [
      'http://localhost:3001',
      'http://localhost:4000',
      'https://nest-photos-frontend.vercel.app',
      process.env.FRONTEND_URL,
    ].filter(Boolean),
  },
  namespace: '/chat',
})
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(ChatGateway.name);

  /** userId → Set of active socketIds. User is online when Set.size > 0. */
  private readonly onlineUsers = new Map<string, Set<string>>();

  /** userId → timestamp of last presence:query. Used for rate limiting. */
  private readonly lastPresenceQuery = new Map<string, number>();

  private readonly PRESENCE_QUERY_COOLDOWN_MS = 5000; // 5 seconds

  constructor(
    private readonly jwtService: JwtService,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(ConversationParties)
    private readonly participantRepository: Repository<ConversationParties>,
  ) {}

  async handleConnection(client: AuthenticatedSocket): Promise<void> {
    this.logger.debug(`[ChatGateway:handleConnection] Client attempting connection: ${client.id}`);
    
    try {
      const token = this.extractToken(client);
      const payload = this.jwtService.verify<{ sub: string }>(token);
      const user = await this.userRepository.findOne({
        where: { id: payload.sub },
      });
      if (!user) throw new Error('User not found');

      client.user = user;

      // --- Presence: register socket ---
      if (!this.onlineUsers.has(user.id)) {
        this.onlineUsers.set(user.id, new Set());
      }
      const sockets = this.onlineUsers.get(user.id)!;
      const wasOffline = sockets.size === 0;
      sockets.add(client.id);
      this.logger.debug(
        `[ChatGateway:handleConnection] User ${user.id} now has ${sockets.size} active socket(s)`,
      );

      // Auto-join conversation rooms and record IDs for disconnect use
      const participations = await this.participantRepository.find({
        where: { user: { id: user.id } },
        relations: ['conversation'],
      });

      const conversationIds: string[] = [];
      for (const p of participations) {
        await client.join(`conversation:${p.conversation.id}`);
        conversationIds.push(p.conversation.id);
        this.logger.debug(
          `[ChatGateway:handleConnection] Client ${client.id} joined room: conversation:${p.conversation.id}`,
        );
      }
      client.conversationIds = conversationIds;

      this.logger.log(
        `[ChatGateway:handleConnection] Client connected: ${client.id} (user: ${user.id}, rooms: ${conversationIds.length})`,
      );

      // Emit user.online only on the first connection (multi-tab safe)
      if (wasOffline) {
        for (const cid of conversationIds) {
          this.server
            .to(`conversation:${cid}`)
            .emit('user.online', { userId: user.id, username: user.username });
        }
      }
    } catch (error) {
      this.logger.warn(
        `[ChatGateway:handleConnection] Unauthorized connection attempt: ${client.id} - ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
      client.disconnect();
    }
  }

  async handleDisconnect(client: AuthenticatedSocket): Promise<void> {
    const user = client.user;
    if (!user) return; // auth never succeeded, nothing to clean up

    const sockets = this.onlineUsers.get(user.id);
    if (!sockets) return;

    sockets.delete(client.id);
    this.logger.log(
      `[ChatGateway:handleDisconnect] Client disconnected: ${client.id} (user: ${user.id}, remaining sockets: ${sockets.size})`,
    );

    // Emit user.offline only when the last socket for this user closes
    if (sockets.size === 0) {
      this.onlineUsers.delete(user.id);

      const lastSeen = new Date();
      await this.userRepository.update(user.id, { lastSeen });
      this.logger.debug(`[ChatGateway:handleDisconnect] User ${user.id} now marked offline`);

      for (const cid of client.conversationIds ?? []) {
        this.server.to(`conversation:${cid}`).emit('user.offline', {
          userId: user.id,
          username: user.username,
          lastSeen: lastSeen.toISOString(),
        });
      }
    }
  }

  @SubscribeMessage('conversation:join')
  async handleJoinConversation(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { conversationId: string },
  ): Promise<void> {
    const user = client.user;
    this.logger.debug(
      `[ChatGateway:handleJoinConversation] User ${user?.id} attempting to join: ${data.conversationId}`,
    );
    
    if (!user) throw new WsException('Unauthorized');

    const membership = await this.participantRepository.findOne({
      where: {
        conversation: { id: data.conversationId },
        user: { id: user.id },
      },
    });

    if (!membership) {
      throw new WsException('Not a participant of this conversation');
    }

    const room = `conversation:${data.conversationId}`;
    await client.join(room);
    this.logger.debug(
      `[ChatGateway:handleJoinConversation] Client ${client.id} joined room: ${room}. Rooms: ${Array.from(client.rooms).join(', ')}`,
    );

    if (!client.conversationIds?.includes(data.conversationId)) {
      client.conversationIds = [...(client.conversationIds ?? []), data.conversationId];
    }
  }

  @SubscribeMessage('conversation:leave')
  async handleLeaveConversation(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { conversationId: string },
  ): Promise<void> {
    await client.leave(`conversation:${data.conversationId}`);
    client.conversationIds = (client.conversationIds ?? []).filter(
      (id) => id !== data.conversationId,
    );
  }

  @SubscribeMessage('presence:query')
  async handlePresenceQuery(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: PresenceQueryDto,
  ): Promise<void> {
    const user = client.user;
    if (!user) {
      client.emit('error', { message: 'Unauthorized' });
      return;
    }

    // Rate limiting: prevent abuse from frequent queries
    const now = Date.now();
    const lastQueryTime = this.lastPresenceQuery.get(user.id) ?? 0;
    if (now - lastQueryTime < this.PRESENCE_QUERY_COOLDOWN_MS) {
      this.logger.debug(
        `Rate-limited presence:query from user ${user.id}`,
      );
      return; // Silently ignore too-frequent requests
    }
    this.lastPresenceQuery.set(user.id, now);

    try {
      if (!data.userIds || data.userIds.length === 0) {
        client.emit('presence:snapshot', { presenceMap: {} });
        return;
      }

      const users = await this.userRepository.find({
        where: { id: In(data.userIds) },
        select: ['id'],
      });

      // Build presence map: userId → isOnline
      const presenceMap: Record<string, boolean> = {};
      for (const u of users) {
        const sockets = this.onlineUsers.get(u.id);
        presenceMap[u.id] = (sockets?.size ?? 0) > 0;
      }

      // Send snapshot only to requesting client
      client.emit('presence:snapshot', { presenceMap });
    } catch (error) {
      this.logger.error(
        `Presence query failed for user ${user.id}: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
      client.emit('error', { message: 'Failed to query presence' });
    }
  }

  @SubscribeMessage('presence:contacts')
  async handlePresenceContacts(
    @ConnectedSocket() client: AuthenticatedSocket,
  ): Promise<void> {
    const user = client.user;
    if (!user) { client.emit('error', { message: 'Unauthorized' }); return; }

    try {
      const conversationIds = client.conversationIds ?? [];
      if (conversationIds.length === 0) {
        client.emit('presence:snapshot', { presenceMap: {} });
        return;
      }

      const parties = await this.participantRepository.find({
        where: { conversation: { id: In(conversationIds) } },
        relations: ['user'],
        select: { id: true, user: { id: true, username: true, lastSeen: true } },
      });

      const seen = new Set<string>();
      const presenceMap: Record<string, { isOnline: boolean; username: string; lastSeen?: string }> = {};

      for (const p of parties) {
        if (seen.has(p.user.id)) continue;
        seen.add(p.user.id);
        if (p.user.id === user.id) continue;

        const sockets = this.onlineUsers.get(p.user.id);
        const isOnline = (sockets?.size ?? 0) > 0;
        presenceMap[p.user.id] = {
          username: p.user.username,
          isOnline,
          ...(!isOnline && p.user.lastSeen ? { lastSeen: p.user.lastSeen.toISOString() } : {}),
        };
      }

      client.emit('presence:snapshot', { presenceMap });
    } catch (error) {
      this.logger.error(
        `presence:contacts failed for user ${user.id}: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
      client.emit('error', { message: 'Failed to fetch presence' });
    }
  }

  // --- Server-side room helpers called by ConversationsService ---

  /** Join all active sockets for a user to a conversation room (mid-session participant add). */
  async joinUserToConversation(userId: string, conversationId: string): Promise<void> {
    const sockets = this.onlineUsers.get(userId);
    if (!sockets) return;

    const room = `conversation:${conversationId}`;
    for (const sid of sockets) {
      const socket = this.server?.sockets?.sockets?.get(sid) as AuthenticatedSocket | undefined;
      if (socket) {
        await socket.join(room);
        if (!socket.conversationIds?.includes(conversationId)) {
          socket.conversationIds = [...(socket.conversationIds ?? []), conversationId];
        }
      }
    }
  }

  /** Remove all active sockets for a user from a conversation room. */
  leaveUserFromConversation(userId: string, conversationId: string): void {
    const sockets = this.onlineUsers.get(userId);
    if (!sockets) return;

    const room = `conversation:${conversationId}`;
    for (const sid of sockets) {
      const socket = this.server?.sockets?.sockets?.get(sid) as AuthenticatedSocket | undefined;
      if (socket) {
        socket.leave(room);
        socket.conversationIds = (socket.conversationIds ?? []).filter(
          (id) => id !== conversationId,
        );
      }
    }
  }

  // --- Emit helpers called by HTTP services ---

  emitMessageCreated(conversationId: string, message: Message): void {
    const room = `conversation:${conversationId}`;
    this.logger.debug(`[ChatGateway:emitMessageCreated] Called with room: ${room}`);
    this.logger.debug(
      `[ChatGateway:emitMessageCreated] Message: id=${message.id}, author=${message.author?.username}`,
    );
    
    // Validate required fields before emitting
    if (!conversationId) {
      this.logger.warn('[ChatGateway:emitMessageCreated] Missing conversationId');
    }
    if (!message.author || !message.author.id) {
      this.logger.warn('[ChatGateway:emitMessageCreated] Message missing author');
    }

    if (!this.server) {
      this.logger.error('[ChatGateway:emitMessageCreated] Socket server is null!');
      return;
    }

    const connectedClients = this.server?.sockets?.sockets?.size || 0;
    this.logger.debug(
      `[ChatGateway:emitMessageCreated] Server state: { serverActive: true, connectedClients: ${connectedClients} }`,
    );

    // Convert entity to plain object and explicitly add IDs for serialization
    const plainMessage = instanceToPlain(message) as any;
    plainMessage.conversationId = message.conversation?.id;
    plainMessage.authorId = message.author?.id;
    this.logger.debug(
      `[ChatGateway:emitMessageCreated] Serialized message with conversationId: ${plainMessage.conversationId}, authorId: ${plainMessage.authorId}`,
    );

    this.server.to(room).emit('message.created', plainMessage);
    this.logger.debug('[ChatGateway:emitMessageCreated] Emit completed');
  }

  emitMessageUpdated(conversationId: string, message: Message): void {
    const room = `conversation:${conversationId}`;
    this.logger.debug(`[ChatGateway:emitMessageUpdated] Called with room: ${room}`);
    this.logger.debug(
      `[ChatGateway:emitMessageUpdated] Message: id=${message.id}, author=${message.author?.username}`,
    );
    
    // Validate required fields before emitting
    if (!conversationId) {
      this.logger.warn('[ChatGateway:emitMessageUpdated] Missing conversationId');
    }
    if (!message.author || !message.author.id) {
      this.logger.warn('[ChatGateway:emitMessageUpdated] Message missing author');
    }

    if (!this.server) {
      this.logger.error('[ChatGateway:emitMessageUpdated] Socket server is null!');
      return;
    }

    const connectedClients = this.server?.sockets?.sockets?.size || 0;
    this.logger.debug(
      `[ChatGateway:emitMessageUpdated] Server state: { serverActive: true, connectedClients: ${connectedClients} }`,
    );

    // Convert entity to plain object and explicitly add IDs for serialization
    const plainMessage = instanceToPlain(message) as any;
    plainMessage.conversationId = message.conversation?.id;
    plainMessage.authorId = message.author?.id;
    this.logger.debug(
      `[ChatGateway:emitMessageUpdated] Serialized message with conversationId: ${plainMessage.conversationId}, authorId: ${plainMessage.authorId}`,
    );

    this.server.to(room).emit('message.updated', plainMessage);
    this.logger.debug('[ChatGateway:emitMessageUpdated] Emit completed');
  }

  emitMessageDeleted(
    conversationId: string,
    payload: { messageId: string },
  ): void {
    this.server
      .to(`conversation:${conversationId}`)
      .emit('message.deleted', payload);
  }

  emitConversationUpdated(conversationId: string, payload: unknown): void {
    this.server
      .to(`conversation:${conversationId}`)
      .emit('conversation.updated', payload);
  }

  emitParticipantAdded(conversationId: string, payload: unknown): void {
    const room = `conversation:${conversationId}`;
    const p = payload as any;
    this.logger.debug(
      `[ChatGateway:emitParticipantAdded] Called with room: ${room}, userId: ${p.userId}`,
    );
    
    // Validate required fields before emitting
    if (!p.userId) {
      this.logger.warn('[ChatGateway:emitParticipantAdded] Participant missing userId');
    }
    if (!p.user) {
      this.logger.warn('[ChatGateway:emitParticipantAdded] Participant missing user object');
    }

    if (!this.server) {
      this.logger.error('[ChatGateway:emitParticipantAdded] Socket server is null!');
      return;
    }

    const connectedClients = this.server?.sockets?.sockets?.size || 0;
    this.logger.debug(
      `[ChatGateway:emitParticipantAdded] Server state: { serverActive: true, connectedClients: ${connectedClients} }`,
    );

    this.server.to(room).emit('conversation.participant_added', payload);
    this.logger.debug('[ChatGateway:emitParticipantAdded] Emit completed');
  }

  emitParticipantRemoved(
    conversationId: string,
    payload: { userId: string; conversationId?: string },
  ): void {
    this.server
      .to(`conversation:${conversationId}`)
      .emit('conversation.participant_removed', payload);
  }

  emitParticipantLeft(
    conversationId: string,
    payload: { userId: string; conversationId?: string },
  ): void {
    this.server
      .to(`conversation:${conversationId}`)
      .emit('conversation.participant_left', payload);
  }

  emitParticipantRoleChanged(
    conversationId: string,
    payload: { conversationId: string; userId: string; role: string },
  ): void {
    this.server
      .to(`conversation:${conversationId}`)
      .emit('conversation.participant_role_changed', payload);
  }

  private extractToken(client: Socket): string {
    const authHeader = client.handshake.headers['authorization'] as string;
    if (authHeader?.startsWith('Bearer ')) {
      return authHeader.slice(7);
    }
    const tokenQuery = client.handshake.auth?.token as string;
    if (tokenQuery) return tokenQuery;
    throw new Error('No token provided');
  }
}
