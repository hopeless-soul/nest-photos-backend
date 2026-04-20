import { IsBoolean, IsDateString, IsOptional, IsString, IsUUID } from 'class-validator';
import { Transform } from 'class-transformer';

export class QueryPhotoDto {
    @IsOptional()
    @IsBoolean()
    @Transform(({ value }) => value === 'true')
    published?: boolean;

    @IsOptional()
    @IsUUID()
    authorId?: string;

    @IsOptional()
    @IsUUID()
    id?: string;

    @IsOptional() 
    @IsString()
    authorEmail?: string;

    @IsOptional() 
    @IsString()
    authorUsername?: string;

    @IsOptional() 
    @IsDateString()
    from?: string;

    @IsOptional() 
    @IsDateString()
    to?: string;
}