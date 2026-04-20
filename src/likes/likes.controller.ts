import { Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { LikesService } from './likes.service';
import { CurrentUser } from '../auth/decorators/user.decorator';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';

@Controller('likes')
export class LikesController {
    constructor(private readonly likesService: LikesService) {}

    @Post('photo/:photoId')
    @UseGuards(AuthGuard('jwt'))
    @HttpCode(HttpStatus.CREATED)
    like(
        @Param('photoId', ParseIntPipe) photoId: number,
        @CurrentUser() user: JwtPayload,
    ): Promise<{ likeCount: number }> {
        return this.likesService.like(photoId, user);
    }

    @Delete('photo/:photoId')
    @UseGuards(AuthGuard('jwt'))
    @HttpCode(HttpStatus.OK)
    unlike(
        @Param('photoId', ParseIntPipe) photoId: number,
        @CurrentUser() user: JwtPayload,
    ): Promise<{ likeCount: number }> {
        return this.likesService.unlike(photoId, user);
    }

    @Get('photo/:photoId')
    @HttpCode(HttpStatus.OK)
    async getLikeCount(
        @Param('photoId', ParseIntPipe) photoId: number,
    ): Promise<{ likeCount: number }> {
        const likeCount = await this.likesService.getLikeCount(photoId);
        return { likeCount };
    }
}
