import { IsString, IsUUID, MaxLength, MinLength } from "class-validator";

export class CreateCommentDto {
    @IsUUID()
    photoId: string;

    @IsString()
    @MinLength(1)
    @MaxLength(500)
    body: string;
}