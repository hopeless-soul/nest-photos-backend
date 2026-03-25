import { IsNumber, IsString, MaxLength, MinLength } from "class-validator";

export class CreateCommentDto {
    @IsNumber()
    photoId: number;

    @IsString()
    @MinLength(1)
    @MaxLength(500)
    body: string;
}