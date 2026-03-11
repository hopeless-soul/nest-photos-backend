import { Injectable, NotFoundException } from '@nestjs/common';
import { CreatePhotoDto } from './dto/create-photo.dto';
import { UpdatePhotoDto } from './dto/update-photo.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { Photo } from './entities/photo.entity';
import { IsNull, Not, Repository } from 'typeorm';

@Injectable()
export class PhotosService {
  constructor(
    @InjectRepository(Photo)
    private photosRepository: Repository<Photo>,
  ) { }

  private async findPhotoOrThrow(id: number): Promise<Photo> {
    const photo = await this.photosRepository.findOneBy({ id });
    if (!photo) throw new NotFoundException(`Photo #${id} not found`);
    return photo;
  }

  create(createPhotoDto: CreatePhotoDto, author: any) {
    const photo = this.photosRepository.create({
      ...createPhotoDto,
      author: { id: author.userId }
    }); // Automatically generates an ID
    return this.photosRepository.save(photo);
  }

  findAll() {
    return this.photosRepository.find();
  }

  async findOne(id: number) {
    return this.findPhotoOrThrow(id);
  }

  async update(id: number, updatePhotoDto: UpdatePhotoDto) {
    const photo = await this.findPhotoOrThrow(id);
    Object.assign(photo, updatePhotoDto);
    return await this.photosRepository.save(photo);
  }

  // soft delete 
  async remove(id: number): Promise<void> {
    const photo = await this.findPhotoOrThrow(id);
    await this.photosRepository.softRemove(photo);
  }

  // restore soft-deleted photo
  async restore(id: number): Promise<Photo> {
    await this.photosRepository.restore(id);
    return await this.findPhotoOrThrow(id);
  }

  // hard delete — only if you explicitly need it
  async hardRemove(id: number): Promise<void> {
    const photo = await this.findPhotoOrThrow(id);
    await this.photosRepository.remove(photo);
  }

  findAllWithDeleted() {
    return this.photosRepository.find({ 
      withDeleted: true,
      where: { deletedAt: Not(IsNull()) } 
    });
  }
}
