import { Expose, Type } from "class-transformer";
import { AuthorDto } from "./author.dto";
import { CommentResponseDto } from '../../comments/dto/comment-response.dto';

export class PhotoResponseDto {
    @Expose() id: string;
    @Expose() title: string;
    @Expose() description: string;
    @Expose() url: string;
    @Expose() isPublished: boolean;
    @Expose() createdAt: Date;
    @Expose() likeCount: number;
    @Expose() hasLiked: boolean;
    @Expose() isSaved: boolean;
    @Expose() @Type(() => AuthorDto) author: AuthorDto;
    @Expose() @Type(() => CommentResponseDto) comments: CommentResponseDto[];
}
