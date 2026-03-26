import { Exclude, Expose } from "class-transformer";
import { User } from '../../users/entities/user.entity';

@Exclude()
export class CommentResponseDto {
    @Expose() id: number;
    @Expose() body: string;
    @Expose() authorId: number;
    @Expose() createdAt: Date;

    @Expose() author: User; 

    constructor(partial: Partial<CommentResponseDto>) {
        Object.assign(this, partial);
    }
}