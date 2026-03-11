import { IsBoolean, IsString, IsUrl, MaxLength } from "class-validator";

export class CreatePhotoDto {
    @IsString()
    @MaxLength(500)
    name: string;

    @IsString()
    description: string;
    
    @IsUrl()
    url: string;

    @IsBoolean()
    isPublished: boolean;
}
