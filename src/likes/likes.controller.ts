import { Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { LikesService } from './likes.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';

@Controller('likes')
export class LikesController {
    constructor(private readonly likesService: LikesService) {}

    @Post('photo/:photoId')
    @UseGuards(AuthGuard('jwt'))
    @HttpCode(HttpStatus.CREATED)
    like(
        @Param('photoId', ParseUUIDPipe) photoId: string,
        @CurrentUser() user: JwtPayload,
    ): Promise<{ likeCount: number }> {
        return this.likesService.like(photoId, user);
    }

    @Delete('photo/:photoId')
    @UseGuards(AuthGuard('jwt'))
    @HttpCode(HttpStatus.OK)
    unlike(
        @Param('photoId', ParseUUIDPipe) photoId: string,
        @CurrentUser() user: JwtPayload,
    ): Promise<{ likeCount: number }> {
        return this.likesService.unlike(photoId, user);
    }

    @Get('photo/:photoId')
    @HttpCode(HttpStatus.OK)
    async getLikeCount(
        @Param('photoId', ParseUUIDPipe) photoId: string,
    ): Promise<{ likeCount: number }> {
        const likeCount = await this.likesService.getLikeCount(photoId);
        return { likeCount };
    }
}
