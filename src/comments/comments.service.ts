import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { plainToInstance } from 'class-transformer';
import { Repository } from 'typeorm';
import { CreateCommentDto } from './dto/create-comment.dto';
import { UpdateCommentDto } from './dto/update-comment.dto';
import { CommentResponseDto } from './dto/comment-response.dto';
import { Comment } from './entities/comment.entity';
import { Role } from 'src/users/enums/role.enum';

@Injectable()
export class CommentsService {
    constructor(
        @InjectRepository(Comment)
        private commentsRepository: Repository<Comment>
    ) { }

    async create(dto: CreateCommentDto, user: any): Promise<Comment> {
        const comment = this.commentsRepository.create({
            ...dto,
            authorId: user.userId,
            author: { 
                id: user.userId,
                email: user.email,
                username: user.username
             }, // Set relation for eager loading
        });
        return this.commentsRepository.save(comment);
    }

    // (excludes soft-deleted by default)
    async findAll(photoId: number): Promise<CommentResponseDto[]> {
        const comments = await this.commentsRepository.find({
            where: { photoId },
            relations: ['author'],
            order: { createdAt: 'DESC' },
        });
        return plainToInstance(CommentResponseDto, comments, { excludeExtraneousValues: true });
    }

    async findOne(id: number): Promise<Comment> {
        const comment = await this.commentsRepository.findOne({ where: { id } });
        if (!comment) throw new NotFoundException(`Comment #${id} not found`);
        return comment;
    }

    async update(id: number, dto: UpdateCommentDto, user: any): Promise<Comment> {
        const comment = await this.findOne(id);

        if (comment.authorId !== user.userId) {
            throw new ForbiddenException('You can only update your own comments');
        }

        Object.assign(comment, dto);
        return this.commentsRepository.save(comment);
    }

    async softDelete(id: number, user: any): Promise<void> {
        const comment = await this.findOne(id);

        // Allow deletion if owner OR admin
        if (comment.authorId !== user.id || user.role !== Role.ADMIN) {
            // throw new ForbiddenException('You do not have permission to delete this comment');
            throw new ForbiddenException(`${comment.authorId} !== ${user.id} || ${user.role} !== ${Role.ADMIN} : ${comment.authorId !== user.id || user.role !== Role.ADMIN}`);
        }

        await this.commentsRepository.softDelete(id);
    }

    async restore(id: number): Promise<void> {
        const result = await this.commentsRepository.restore(id);
        if (result.affected === 0) throw new NotFoundException(`Comment #${id} not found or not soft-deleted`);
    }

    // (permanent, bypasses soft delete)
    async hardDelete(id: number): Promise<void> {
        // withDeleted: true so we can hard-delete even soft-deleted records
        const comment = await this.commentsRepository.findOne({
            where: { id },
            withDeleted: true,
        });
        if (!comment) throw new NotFoundException(`Comment #${id} not found`);
        await this.commentsRepository.remove(comment);
    }
}
