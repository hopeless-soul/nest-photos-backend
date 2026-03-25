import { Exclude, Expose } from "class-transformer";

@Exclude()
export class CommentResponseDto {
    @Expose() id: number;
    @Expose() body: string;
    @Expose() authorId: number;
    @Expose() createdAt: Date;

    constructor(partial: Partial<CommentResponseDto>) {
        Object.assign(this, partial);
    }
}