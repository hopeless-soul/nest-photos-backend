import {
    Controller,
    Get,
    Post,
    Body,
    Patch,
    Param,
    Delete,
    HttpStatus,
    HttpCode,
    UseGuards,
    ParseIntPipe,
    ParseUUIDPipe,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

import { CommentsService } from './comments.service';
import { CreateCommentDto } from './dto/create-comment.dto';
import { UpdateCommentDto } from './dto/update-comment.dto';
import { Comment } from './entities/comment.entity';

import { CommentResponseDto } from './dto/comment-response.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { Role } from '../users/enums/role.enum';
import { Roles } from '../common/decorators/roles.decorator';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';

@Controller('comments')
export class CommentsController {
    constructor(private readonly commentsService: CommentsService) { }

    @Post()
    @UseGuards(AuthGuard('jwt'))
    @HttpCode(HttpStatus.CREATED)
    create(
        @Body() createCommentDto: CreateCommentDto,
        @CurrentUser() user: JwtPayload,
    ): Promise<Comment> {
        return this.commentsService.create(createCommentDto, user);
    }

    @Get('photo/:photoId')
    @HttpCode(HttpStatus.OK)
    findAllByPhoto(
        @Param('photoId', ParseUUIDPipe) photoId: string,
    ): Promise<CommentResponseDto[]> {
        return this.commentsService.findAll(photoId);
    }

    @Get(':id')
    @UseGuards(AuthGuard('jwt'))
    @HttpCode(HttpStatus.OK)
    findOne(@Param('id', ParseIntPipe) id: number): Promise<Comment> {
        return this.commentsService.findOne(id);
    }

    @Patch(':id')
    @UseGuards(AuthGuard('jwt'))
    @HttpCode(HttpStatus.OK)
    update(
        @Param('id', ParseIntPipe) id: number,
        @Body() updateCommentDto: UpdateCommentDto,
        @CurrentUser() user: JwtPayload,
    ): Promise<Comment> {
        return this.commentsService.update(id, updateCommentDto, user);
    }

    @Delete(':id')
    @UseGuards(AuthGuard('jwt'))
    @HttpCode(HttpStatus.NO_CONTENT)
    softDelete(
        @Param('id', ParseIntPipe) id: number,
        @CurrentUser() user: JwtPayload,
    ): Promise<void> {
        // Note: Similar to update, verify ownership or ADMIN role before deleting.
        return this.commentsService.softDelete(id, user);
    }

    @Patch(':id/restore')
    @UseGuards(AuthGuard('jwt'), RolesGuard)
    @Roles(Role.ADMIN)
    @HttpCode(HttpStatus.OK)
    restore(@Param('id', ParseIntPipe) id: number): Promise<void> {
        return this.commentsService.restore(id);
    }

    @Delete(':id/hard')
    @UseGuards(AuthGuard('jwt'), RolesGuard)
    @Roles(Role.ADMIN)
    @HttpCode(HttpStatus.NO_CONTENT)
    hardDelete(@Param('id', ParseIntPipe) id: number): Promise<void> {
        return this.commentsService.hardDelete(id);
    }
}