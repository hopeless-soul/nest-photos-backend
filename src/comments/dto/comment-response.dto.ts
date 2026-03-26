import { Exclude, Expose, Transform } from "class-transformer";

@Exclude()
export class CommentResponseDto {
    @Expose() id: number;
    @Expose() body: string;
    @Expose() authorId: number;
    @Expose() createdAt: Date;

    @Expose()
    @Transform(({ obj }) => obj.author
        ? { id: obj.author.id, username: obj.author.username, email: obj.author.email }
        : null
    )
    author: { id: number; username: string; email: string } | null;

    constructor(partial: Partial<CommentResponseDto>) {
        Object.assign(this, partial);
    }
}