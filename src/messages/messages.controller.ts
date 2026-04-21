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
    Query,
    UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import type { JwtPayload } from 'src/auth/interfaces/jwt-payload.interface';
import { EditMessageDto } from './dto/edit-message.dto';
import { ListMessagesDto } from './dto/list-messages.dto';
import { SendMessageDto } from './dto/send-message.dto';
import { MessagesService } from './messages.service';

@Controller('conversations/:conversationId/messages')
@UseGuards(JwtAuthGuard)
export class MessagesController {
    constructor(private readonly messagesService: MessagesService) { }

    @Post()
    @Throttle({ default: { limit: 30, ttl: 60000 } })
    send(
        @CurrentUser() user: JwtPayload,
        @Param('conversationId', ParseUUIDPipe) conversationId: string,
        @Body() dto: SendMessageDto,
    ) {
        return this.messagesService.send(user, conversationId, dto);
    }

    @Get()
    list(
        @CurrentUser() user: JwtPayload,
        @Param('conversationId', ParseUUIDPipe) conversationId: string,
        @Query() query: ListMessagesDto,
    ) {
        return this.messagesService.list(user, conversationId, query);
    }

    @Patch(':messageId')
    edit(
        @CurrentUser() user: JwtPayload,
        @Param('conversationId', ParseUUIDPipe) conversationId: string,
        @Param('messageId', ParseUUIDPipe) messageId: string,
        @Body() dto: EditMessageDto,
    ) {
        return this.messagesService.edit(user, conversationId, messageId, dto);
    }

    @Delete(':messageId')
    @HttpCode(HttpStatus.NO_CONTENT)
    delete(
        @CurrentUser() user: JwtPayload,
        @Param('conversationId', ParseUUIDPipe) conversationId: string,
        @Param('messageId', ParseUUIDPipe) messageId: string,
    ) {
        return this.messagesService.delete(user, conversationId, messageId);
    }
}
