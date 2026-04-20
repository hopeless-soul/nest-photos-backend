import { IsBoolean, IsString, IsUrl, MaxLength } from "class-validator";

export class CreatePhotoDto {
    @IsString()
    @MaxLength(500)
    title: string;

    @IsString()
    @MaxLength(500)
    description: string;

    @IsUrl({
        require_protocol: true, // must have http:// or https://
        require_tld: false, // allows localhost and local addresses
    }, { message: 'url must be a valid URL' })
    url: string;

    @IsBoolean()
    isPublished: boolean;
}
