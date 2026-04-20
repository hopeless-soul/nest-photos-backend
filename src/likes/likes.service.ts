import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Like } from './entities/like.entity';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';

@Injectable()
export class LikesService {
    constructor(
        @InjectRepository(Like)
        private likesRepository: Repository<Like>,
    ) {}

    async like(photoId: string, user: JwtPayload): Promise<{ likeCount: number }> {
        // Check first to give a descriptive ConflictException (409).
        // Alternatively, we could let the DB @Unique constraint throw and catch
        // the QueryFailedError — but that leaks DB internals and is harder to read.
        const existing = await this.likesRepository.findOne({ where: { photoId, userId: user.userId } });
        if (existing) throw new ConflictException('You have already liked this photo');

        const like = this.likesRepository.create({ photoId, userId: user.userId });
        await this.likesRepository.save(like);

        // Return the fresh count after the insert so the client doesn't need a second request.
        const likeCount = await this.getLikeCount(photoId);
        return { likeCount };
    }

    async unlike(photoId: string, user: JwtPayload): Promise<{ likeCount: number }> {
        const like = await this.likesRepository.findOne({ where: { photoId, userId: user.userId } });
        if (!like) throw new NotFoundException('You have not liked this photo');

        // .remove() works on an entity instance and handles the hard delete.
        // We don't use .delete({ photoId, userId }) here because we need the
        // entity to exist first (to produce a NotFoundException if it doesn't).
        await this.likesRepository.remove(like);

        const likeCount = await this.getLikeCount(photoId);
        return { likeCount };
    }

    async getLikeCount(photoId: string): Promise<number> {
        return this.likesRepository.count({ where: { photoId } });
    }

    async hasUserLiked(photoId: string, userId: string): Promise<boolean> {
        const like = await this.likesRepository.findOne({ where: { photoId, userId } });
        // Double negation !! coerces null → false, entity → true
        return !!like;
    }
}
