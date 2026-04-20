import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { plainToInstance } from 'class-transformer';
import { Repository } from 'typeorm';
import { Bookmark } from './entities/bookmark.entity';
import { Photo } from '../photos/entities/photo.entity';
import { LikesService } from '../likes/likes.service';
import { PhotoResponseDto } from '../photos/dto/photo-response.dto';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';

@Injectable()
export class BookmarksService {
    constructor(
        @InjectRepository(Bookmark)
        private bookmarksRepository: Repository<Bookmark>,
        @InjectRepository(Photo)
        private photosRepository: Repository<Photo>,
        private likesService: LikesService,
    ) {}

    async save(photoId: number, user: JwtPayload): Promise<PhotoResponseDto> {
        const photo = await this.photosRepository.findOne({
            where: { id: photoId },
            relations: { author: true, comments: { author: true } },
        });
        if (!photo) throw new NotFoundException(`Photo #${photoId} not found`);

        const existing = await this.bookmarksRepository.findOne({ where: { photoId, userId: user.userId } });
        if (existing) throw new ConflictException('You have already saved this photo');

        const bookmark = this.bookmarksRepository.create({ photoId, userId: user.userId });
        await this.bookmarksRepository.save(bookmark);

        const enriched = {
            ...photo,
            likeCount: await this.likesService.getLikeCount(photo.id),
            hasLiked: await this.likesService.hasUserLiked(photo.id, user.userId),
            isSaved: true,
        };
        return plainToInstance(PhotoResponseDto, enriched, { excludeExtraneousValues: true });
    }

    async unsave(photoId: number, user: JwtPayload): Promise<void> {
        const bookmark = await this.bookmarksRepository.findOne({ where: { photoId, userId: user.userId } });
        if (!bookmark) throw new NotFoundException('You have not saved this photo');
        await this.bookmarksRepository.remove(bookmark);
    }

    async findSavedPhotos(userId: number): Promise<PhotoResponseDto[]> {
        // We use QueryBuilder instead of find() here for two reasons:
        //
        // 1. Filtering soft-deleted photos: TypeORM's soft-delete filter
        //    (deletedAt IS NULL) only applies automatically when you query
        //    the Photo repository directly. When loading Photo as a *relation*
        //    of Bookmark, the filter is NOT applied automatically — we must
        //    add the condition manually in the JOIN clause.
        //
        // 2. Ordering by bookmark.createdAt (not photo.createdAt): the "most
        //    recently saved" order lives on the Bookmark row, not the Photo row,
        //    so we need to reference the bookmark alias in ORDER BY.
        const bookmarks = await this.bookmarksRepository
            .createQueryBuilder('bookmark')
            // innerJoin (vs leftJoin): if the photo was hard-deleted and the
            // FK row is gone, innerJoin silently drops it from results.
            // The extra condition 'photo.deletedAt IS NULL' handles soft deletes.
            .innerJoinAndSelect('bookmark.photo', 'photo', 'photo.deletedAt IS NULL')
            .leftJoinAndSelect('photo.author', 'author')
            .leftJoinAndSelect('photo.comments', 'comments')
            .leftJoinAndSelect('comments.author', 'commentAuthor')
            .where('bookmark.userId = :userId', { userId })
            .orderBy('bookmark.createdAt', 'DESC')
            .getMany();

        const photos = bookmarks.map((b) => b.photo);

        const enriched = await Promise.all(
            photos.map(async (photo) => ({
                ...photo,
                likeCount: await this.likesService.getLikeCount(photo.id),
                hasLiked: await this.likesService.hasUserLiked(photo.id, userId),
                // All photos in this list are bookmarked by definition —
                // no need to query the DB for each one.
                isSaved: true,
            })),
        );

        return plainToInstance(PhotoResponseDto, enriched, { excludeExtraneousValues: true });
    }

    async hasUserSaved(photoId: number, userId: number): Promise<boolean> {
        const bookmark = await this.bookmarksRepository.findOne({ where: { photoId, userId } });
        return !!bookmark;
    }
}
