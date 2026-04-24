import { Controller, Get, Post, Body, Patch, Param, Delete, HttpStatus, HttpCode, UseGuards, Query, UseInterceptors } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { PhotosService } from './photos.service';
import { CreatePhotoDto } from './dto/create-photo.dto';
import { UpdatePhotoDto } from './dto/update-photo.dto';
import { Photo } from './entities/photo.entity';
import { Roles } from '../common/decorators/roles.decorator';
import { PhotoResponseDto } from './dto/photo-response.dto';
import { QueryPhotoDto } from './dto/query-photo.dto';
import { Role } from '../users/enums/role.enum';
import { RolesGuard } from '../common/guards/roles.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { OptionalJwtGuard } from '../common/guards/optional-jwt.guard';
import { PhotoStatsService } from './photo-stats.service';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { CacheInterceptor, CacheTTL } from '@nestjs/cache-manager';


@Controller('photos')
export class PhotosController {
  constructor(
    private readonly photosService: PhotosService,
    private readonly photoStatsService: PhotoStatsService
  ) { }

  @Get('public')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(CacheInterceptor)
  @CacheTTL(60000) // Cache for 60 seconds
  getPublicFeed(): Promise<PhotoResponseDto[]> {
    return this.photosService.getPublicFeed();
  }

  @Get('stats/daily')
  @UseGuards(AuthGuard('jwt'), RolesGuard)
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  getDailyStats(): Promise<{ date: string; count: number }[]> {
    return this.photoStatsService.getDailyStats();
  }

  @Post()
  @UseGuards(AuthGuard('jwt'))
  @HttpCode(HttpStatus.CREATED)
  create(@Body() createPhotoDto: CreatePhotoDto, @CurrentUser() user: JwtPayload): Promise<Photo> {
    console.log('incoming body:', createPhotoDto);
    return this.photosService.create(createPhotoDto, user);
  }

  @Get()
  @UseGuards(AuthGuard('jwt'), RolesGuard)
  @Roles(Role.ADMIN, Role.USER)
  @HttpCode(HttpStatus.OK)
  findAll(
    @CurrentUser() user: JwtPayload,
    @Query() query: QueryPhotoDto
  ): Promise<PhotoResponseDto[]> {
    return this.photosService.findAll(user, query);
  }

  @Get('feed')
  @UseGuards(AuthGuard('jwt'))
  @HttpCode(HttpStatus.OK)
  getFeed(@CurrentUser() user: JwtPayload): Promise<PhotoResponseDto[]> {
    return this.photosService.getFeed(user.userId);
  }

  @Get('public/user/:username')
  getPublicUserPhotos(@Param('username') username: string) {
    return this.photosService.getPublicUserPhotos(username);
  }

  @Get('public/:id')
  @UseGuards(OptionalJwtGuard)
  getPublicById(@Param('id') id: string, @CurrentUser() user: JwtPayload | null) {
    return this.photosService.getPublicById(id, user?.userId ?? undefined);
  }

  @Get('deleted')
  @UseGuards(AuthGuard('jwt'), RolesGuard)
  @Roles(Role.ADMIN)
  findAllWithDeleted() {
    return this.photosService.findAllWithDeleted();
  }

  @Get(':id')
  @UseGuards(AuthGuard('jwt'))
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.photosService.findOne(id, user);
  }

  @Patch(':id')
  @UseGuards(AuthGuard('jwt'))
  update(@Param('id') id: string, @Body() updatePhotoDto: UpdatePhotoDto, @CurrentUser() user: JwtPayload) {
    return this.photosService.update(id, updatePhotoDto, user);
  }

  @Delete(':id')
  @UseGuards(AuthGuard('jwt'), RolesGuard)
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string) {
    return this.photosService.remove(id);
  }
}
