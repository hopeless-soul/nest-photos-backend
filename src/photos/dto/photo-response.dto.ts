import { Expose, Type } from "class-transformer";
import { AuthorDto } from "./author.dto";

export class PhotoResponseDto {
    @Expose() id: number;
    @Expose() title: string;
    @Expose() description: string;
    @Expose() url: string;
    @Expose() isPublished: boolean;
    @Expose() createdAt: Date;
    @Expose() @Type(() => AuthorDto) author: AuthorDto;
}
