import { IsArray, IsEmail, IsEnum, IsOptional, IsString, IsUrl, MaxLength, MinLength } from "class-validator";
import { Role } from "../enums/role.enum";

export class CreateUserDto {
    @IsEmail()
    @MaxLength(100)
    email: string;

    @IsString()
    @MaxLength(50)
    username: string;

    @IsString()
    @MinLength(8)
    password: string;

    @IsArray()
    @IsEnum(Role, { each: true })
    @IsOptional()
    roles?: Role[];

    @IsUrl()
    @MaxLength(500)
    @IsOptional()
    avatarUrl?: string;

    @IsString()
    @MaxLength(300)
    @IsOptional()
    bio?: string;
}
