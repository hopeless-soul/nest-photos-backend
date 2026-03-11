import { Controller, Get, Post, Body, Patch, Param, Delete, HttpStatus, HttpCode, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { PhotosService } from './photos.service';
import { CreatePhotoDto } from './dto/create-photo.dto';
import { UpdatePhotoDto } from './dto/update-photo.dto';
import { Photo } from './entities/photo.entity';
import { CurrentUser } from 'src/auth/decorators/user.decorator';

@Controller('photos')
export class PhotosController {
  constructor(private readonly photosService: PhotosService) {
    
  }

  @Post()
  @UseGuards(AuthGuard('jwt'))
  @HttpCode(HttpStatus.CREATED) // 201
  create(@Body() createPhotoDto: CreatePhotoDto, @CurrentUser() user: any): Promise<Photo> {
    return this.photosService.create(createPhotoDto, user);
  }

  @Get()
  @HttpCode(HttpStatus.OK) // 200
  findAll() {
    return this.photosService.findAll();
  }

  @Get('deleted')
  findAllWithDeleted() {
    return this.photosService.findAllWithDeleted();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.photosService.findOne(+id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updatePhotoDto: UpdatePhotoDto) {
    return this.photosService.update(+id, updatePhotoDto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT) // 204
  remove(@Param('id') id: string) {
    return this.photosService.remove(+id);
  }

  
}
