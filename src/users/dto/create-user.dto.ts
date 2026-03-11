import { IsArray, IsEmail, IsEnum, IsOptional, IsString, MaxLength, MinLength } from "class-validator";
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
}
