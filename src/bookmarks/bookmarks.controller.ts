import { Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { BookmarksService } from './bookmarks.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PhotoResponseDto } from '../photos/dto/photo-response.dto';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';

@Controller('users/me/bookmarks')
// Applying the guard at class level means every route in this controller
// requires a valid JWT. This is cleaner than repeating @UseGuards on each
// handler when all routes share the same auth requirement.
@UseGuards(AuthGuard('jwt'))
export class BookmarksController {
    constructor(private readonly bookmarksService: BookmarksService) { }

    @Get('photo')
    @HttpCode(HttpStatus.OK)
    findSavedPhotos(@CurrentUser() user: JwtPayload): Promise<PhotoResponseDto[]> {
        return this.bookmarksService.findSavedPhotos(user.userId);
    }

    @Post('photo/:photoId')
    @HttpCode(HttpStatus.CREATED)
    save(
        @Param('photoId', ParseUUIDPipe) photoId: string,
        @CurrentUser() user: JwtPayload,
    ): Promise<PhotoResponseDto> {
        return this.bookmarksService.save(photoId, user);
    }

    @Delete('photo/:photoId')
    @HttpCode(HttpStatus.NO_CONTENT)
    unsave(
        @Param('photoId', ParseUUIDPipe) photoId: string,
        @CurrentUser() user: JwtPayload,
    ): Promise<void> {
        return this.bookmarksService.unsave(photoId, user);
    }
}
