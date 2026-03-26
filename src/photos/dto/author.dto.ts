import { Expose } from "class-transformer";

export class AuthorDto {
    @Expose() id: number;
    @Expose() username: string;
    @Expose() email: string;
    @Expose() avatarUrl: string | null;
}