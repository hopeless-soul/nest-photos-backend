import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../users/enums/role.enum';
import type { JwtPayload } from 'src/auth/interfaces/jwt-payload.interface';
import { ConversationsService } from './conversations.service';
import { CreateConversationDto } from './dto/create-conversation.dto';
import { InviteParticipantsDto } from './dto/invite-participants.dto';
import { UpdateConversationDto } from './dto/update-conversation.dto';
import { UpdateParticipantRoleDto } from './dto/update-participant-role.dto';

@Controller('conversations')
@UseGuards(JwtAuthGuard)
export class ConversationsController {
  constructor(private readonly conversationsService: ConversationsService) {}

  @Post()
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateConversationDto) {
    return this.conversationsService.create(user, dto);
  }

  @Get()
  findAll(@CurrentUser() user: JwtPayload) {
    return this.conversationsService.findAllForUser(user);
  }

  @Get(':conversationId')
  findOne(
    @CurrentUser() user: JwtPayload,
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
  ) {
    return this.conversationsService.findOne(user, conversationId);
  }

  @Patch(':conversationId')
  update(
    @CurrentUser() user: JwtPayload,
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @Body() dto: UpdateConversationDto,
  ) {
    return this.conversationsService.update(user, conversationId, dto);
  }

  @Delete(':conversationId')
  @HttpCode(HttpStatus.NO_CONTENT)
  softDelete(
    @CurrentUser() user: JwtPayload,
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
  ) {
    return this.conversationsService.softDelete(user, conversationId);
  }

  @Delete(':conversationId/hard')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  hardDelete(@Param('conversationId', ParseUUIDPipe) conversationId: string) {
    return this.conversationsService.hardDelete(conversationId);
  }

  @Post(':conversationId/participants')
  inviteParticipants(
    @CurrentUser() user: JwtPayload,
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @Body() dto: InviteParticipantsDto,
  ) {
    return this.conversationsService.inviteParticipants(user, conversationId, dto);
  }

  @Delete(':conversationId/participants/me')
  @HttpCode(HttpStatus.NO_CONTENT)
  leave(
    @CurrentUser() user: JwtPayload,
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
  ) {
    return this.conversationsService.leaveConversation(user, conversationId);
  }

  @Patch(':conversationId/participants/:userId/role')
  @HttpCode(HttpStatus.NO_CONTENT)
  updateParticipantRole(
    @CurrentUser() user: JwtPayload,
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: UpdateParticipantRoleDto,
  ) {
    return this.conversationsService.updateParticipantRole(user, conversationId, userId, dto.role);
  }

  @Delete(':conversationId/participants/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  removeParticipant(
    @CurrentUser() user: JwtPayload,
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
  ) {
    return this.conversationsService.removeParticipant(
      user,
      conversationId,
      userId,
    );
  }
}
