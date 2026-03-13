import { IsBoolean, IsInt, IsOptional } from 'class-validator';
import { Transform } from 'class-transformer';

export class QueryPhotoDto {
    @IsOptional()
    @IsBoolean()
    @Transform(({ value }) => value === 'true')
    published?: boolean;

    @IsOptional()
    @IsInt()
    @Transform(({ value }) => parseInt(value, 10))
    authorId?: number;
}