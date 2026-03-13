import { Injectable, NotFoundException } from '@nestjs/common';
import { CreatePhotoDto } from './dto/create-photo.dto';
import { UpdatePhotoDto } from './dto/update-photo.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { Photo } from './entities/photo.entity';
import { IsNull, Not, Repository } from 'typeorm';
import { plainToInstance } from 'class-transformer';
import { PhotoResponseDto } from './dto/photo-response.dto';
import { Role } from 'src/users/enums/role.enum';
import { QueryPhotoDto } from './dto/query-photo.dto';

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

  async findAll(user: any, query: QueryPhotoDto = {}) {
    const isAdmin = user.roles.includes(Role.ADMIN);

    const where: any = isAdmin
      ? {}
      : { author: { id: user.userId } };  // ← filter by relation, not top-level id

    // apply published filter if provided
    if (query.published !== undefined) {
      where.isPublished = query.published;
    }

    // admin can filter by specific authorId
    if (isAdmin && query.authorId) where.author = { id: query.authorId };

    return await this.photosRepository.find({
      where,
      relations: { author: true },
      order: { createdAt: 'DESC' },
    }).then(photos => plainToInstance(PhotoResponseDto, photos, { excludeExtraneousValues: true }));
  }

  async findOne(id: number, user: any) {
    const photo = await this.findPhotoOrThrow(id);
    const isAdmin = user.roles.includes(Role.ADMIN);
    if (!isAdmin && photo.author.id !== user.userId) {
      throw new NotFoundException(`Photo #${id} not found for current user`);
    }
    return photo;
  }

  async update(id: number, updatePhotoDto: UpdatePhotoDto, user: any) {
    const photo = await this.findPhotoOrThrow(id);
    const isAdmin = user.roles.includes(Role.ADMIN);
    if (!isAdmin && photo.author.id !== user.userId) {
      throw new NotFoundException(`Photo #${id} not found for current user`);
    }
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

  async getFeed(): Promise<PhotoResponseDto[]> {
    const photos = await this.photosRepository.find({
      where: { isPublished: true },
      relations: { author: true },
      order: { createdAt: 'DESC' },
    });
    return plainToInstance(PhotoResponseDto, photos, { excludeExtraneousValues: true });
  }

  async getPublicFeed(): Promise<PhotoResponseDto[]> {
    const photos = await this.photosRepository.find({
      where: { isPublished: true },
      relations: { author: true },
      order: { createdAt: 'DESC' },
      take: 2,
    });
    return plainToInstance(PhotoResponseDto, photos, { excludeExtraneousValues: true });
  }

}
