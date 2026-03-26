import { Controller, Get, Post, Body, Patch, Param, Delete, HttpStatus, HttpCode, UseGuards, Query } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { PhotosService } from './photos.service';
import { CreatePhotoDto } from './dto/create-photo.dto';
import { UpdatePhotoDto } from './dto/update-photo.dto';
import { Photo } from './entities/photo.entity';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { Roles } from 'src/auth/decorators/roles.decorator';
import { Role } from 'src/users/enums/role.enum';
import { PhotoResponseDto } from './dto/photo-response.dto';
import { QueryPhotoDto } from './dto/query-photo.dto';


@Controller('photos')
export class PhotosController {
  constructor(private readonly photosService: PhotosService) { }

  @Get('public')
  @HttpCode(HttpStatus.OK)
  getPublicFeed(): Promise<PhotoResponseDto[]> {
    return this.photosService.getPublicFeed();
  }

  @Get('stats/daily')
  @UseGuards(AuthGuard('jwt'), RolesGuard)
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  getDailyStats(): Promise<{ date: string; count: number }[]> {
    return this.photosService.getDailyStats();
  }

  @Post()
  @UseGuards(AuthGuard('jwt'))
  @HttpCode(HttpStatus.CREATED)
  create(@Body() createPhotoDto: CreatePhotoDto, @CurrentUser() user: any): Promise<Photo> {
    console.log('incoming body:', createPhotoDto);
    return this.photosService.create(createPhotoDto, user);
  }

  @Get()
  @UseGuards(AuthGuard('jwt'), RolesGuard)
  @Roles(Role.ADMIN, Role.USER)
  @HttpCode(HttpStatus.OK)
  findAll(
    @CurrentUser() user: any,
    @Query() query: QueryPhotoDto
  ): Promise<PhotoResponseDto[]> {
    return this.photosService.findAll(user, query);
  }

  @Get('feed')
  @UseGuards(AuthGuard('jwt'))
  @HttpCode(HttpStatus.OK)
  getFeed(@CurrentUser() user: any): Promise<PhotoResponseDto[]> {
    return this.photosService.getFeed(user.userId);
  }

  @Get('public/user/:username')
  getPublicUserPhotos(@Param('username') username: string) {
    return this.photosService.getPublicUserPhotos(username);
  }

  @Get('deleted')
  @UseGuards(AuthGuard('jwt'), RolesGuard)
  @Roles(Role.ADMIN)
  findAllWithDeleted() {
    return this.photosService.findAllWithDeleted();
  }

  @Get(':id')
  @UseGuards(AuthGuard('jwt'))
  findOne(@Param('id') id: string, @CurrentUser() user: any) {
    return this.photosService.findOne(+id, user);
  }

  @Patch(':id')
  @UseGuards(AuthGuard('jwt'))
  update(@Param('id') id: string, @Body() updatePhotoDto: UpdatePhotoDto, @CurrentUser() user: any) {
    return this.photosService.update(+id, updatePhotoDto, user);
  }

  @Delete(':id')
  @UseGuards(AuthGuard('jwt'), RolesGuard)
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string) {
    return this.photosService.remove(+id);
  }
}
