import { AuthorDto } from "./author.dto";

export class PhotoResponseDto {
    id: number;
    title: string;
    description: string;
    url: string;
    isPublished: boolean;
    createdAt: Date;
    author: AuthorDto;
}
