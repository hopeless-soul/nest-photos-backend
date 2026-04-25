import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { User } from './entities/user.entity';
import * as bcrypt from 'bcrypt';
import { Role } from './enums/role.enum';
import { QueryUserDto } from './dto/query-user.dto';
import { UserSearchResponseDto } from './dto/user-search-response.dto';
import { Between, ILike, MoreThanOrEqual, LessThanOrEqual, Not, IsNull, Repository, ArrayContains, DataSource } from 'typeorm';
import { JwtPayload } from 'src/auth/interfaces/jwt-payload.interface';
import { plainToInstance } from 'class-transformer';


@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    private readonly dataSource: DataSource,
  ) { }

  private async findUserOrThrow(id: string): Promise<User> {
    const user = await this.usersRepository.findOneBy({ id });
    if (!user) throw new NotFoundException(`User #${id} not found`);
    return user;
  }

  async create(createUserDto: CreateUserDto, currentUser: JwtPayload) {
    return this.dataSource.transaction(async (manager) => {
      const userRepo = manager.getRepository(User);

      const exists = await userRepo.findOne({
        where: [
          { email: createUserDto.email },
          { username: createUserDto.username },
        ],
      });

      if (exists) {
        throw new ConflictException('Email or username already exists');
      }

      const roles = currentUser?.roles?.includes(Role.ADMIN)
        ? (createUserDto.roles ?? [Role.USER])
        : [Role.USER];

      const user = userRepo.create({
        ...createUserDto,
        roles,
        password: await bcrypt.hash(createUserDto.password, 10),
      });

      try {
        const saved = await userRepo.save(user);
        const { password, ...result } = saved;
        return result;
      } catch (err: unknown) {
        // handle race condition from unique constraint violation (e.g. two admins creating users with same email simultaneously)
        if (
          err &&
          typeof err === 'object' &&
          'code' in err &&
          (err as { code?: string }).code === '23505' // Postgres unique violation
        ) {
          throw new ConflictException('Email or username already exists');
        }
        throw err;
      }
    });
  }

  findAll(query: QueryUserDto) {
    const where: any = {};
    if (query.id) where.id = query.id;
    if (query.email) where.email = ILike(`%${query.email}%`);
    if (query.username) where.username = ILike(`%${query.username}%`);
    if (query.from && query.to) where.createdAt = Between(new Date(query.from), new Date(query.to));
    else if (query.from) where.createdAt = MoreThanOrEqual(new Date(query.from));
    else if (query.to) where.createdAt = LessThanOrEqual(new Date(query.to));
    if (query.role) { where.roles = ArrayContains([query.role]); }

    return this.usersRepository.find({ where, order: { createdAt: 'DESC' } });
  }

  findOne(id: string): Promise<User> {
    return this.findUserOrThrow(id);
  }

  findAllWithDeleted() {
    return this.usersRepository.find({
      withDeleted: true,
      where: { id: Not(IsNull()) }
    });
  }

  // used by auth — needs password, so we explicitly select it back
  async findOneByEmail(email: string): Promise<User> {
    const user = await this.usersRepository.findOne({
      where: { email, isActive: true },
      select: ['id', 'email', 'username', 'password', 'roles', 'isActive']
    })
    if (!user) throw new NotFoundException(`User with email ${email} not found`);
    return user;
  }

  async findOneByIdentifier(identifier: string): Promise<User | null> {
    const isEmail = identifier.includes('@');
    return this.usersRepository.findOne({
      where: isEmail
        ? { email: identifier, isActive: true }
        : { username: identifier, isActive: true },
      select: ['id', 'email', 'username', 'password', 'roles', 'isActive'],
    });
  }

  async getPublicProfile(username: string) {
    const user = await this.usersRepository.findOneBy({ username });
    if (!user) throw new NotFoundException(`User ${username} not found`);
    const { password, ...result } = user;
    return result;
  }

  async searchByUsername(query: string): Promise<UserSearchResponseDto[]> {
    if (!query || query.length < 2) return [];
    const qb = this.usersRepository
      .createQueryBuilder('user')
      .where('user.username ILIKE :q', { q: `%${query}%` })
      .andWhere('user.isActive = :active', { active: true })
      .orderBy('user.username', 'ASC')
      .take(20);
    qb.loadRelationCountAndMap('user.postCount', 'user.photos', 'photo',
      (qb2) => qb2.where('photo.isPublished = :pub', { pub: true }));
    const users = await qb.getMany();
    return plainToInstance(UserSearchResponseDto, users, { excludeExtraneousValues: true });
  }


  async update(id: string, updateUserDto: UpdateUserDto) {
    const user = await this.findUserOrThrow(id);

    if (updateUserDto.password) {
      updateUserDto.password = await bcrypt.hash(updateUserDto.password, 10);
    }

    Object.assign(user, updateUserDto);
    const { password, ...result } = await this.usersRepository.save(user);
    return result;
  }

  async remove(id: string) {
    const user = await this.findUserOrThrow(id);
    return this.usersRepository.softRemove(user);
  }

  async restore(id: string): Promise<User> {
    const user = await this.usersRepository.findOne({
      withDeleted: true,
      where: { id }
    });
    if (!user) throw new NotFoundException(`Deleted user #${id} not found`);
    await this.usersRepository.restore(id);
    return this.findOne(id);
  }
}
