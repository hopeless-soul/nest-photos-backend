import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { User } from './entities/user.entity';
import { IsNull, Not, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { Role } from './enums/role.enum';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private usersRepository: Repository<User>,
  ) { }

  private async findUserOrThrow(id: number): Promise<User> {
    const user = await this.usersRepository.findOneBy({ id });
    if (!user) throw new NotFoundException(`User #${id} not found`);
    return user;
  }

  async create(createUserDto: CreateUserDto, currentUser: any) {
    const exists = await this.usersRepository.findOneBy([
      { email: createUserDto.email },
      { username: createUserDto.username },
    ])
    if (exists) {
      throw new ConflictException('Email or username already exists');
    }

    // only admins can assign roles — everyone else gets USER by default
    const roles = currentUser?.roles?.includes(Role.ADMIN)
      ? (createUserDto.roles ?? [Role.USER])
      : [Role.USER];

    const user = this.usersRepository.create({
      ...createUserDto,
      roles,
      password: await bcrypt.hash(createUserDto.password, 10),
    });
    const { password, ...result } = await this.usersRepository.save(user);
    return result;
  }

  findAll() {
    return this.usersRepository.find();
  }

  findOne(id: number): Promise<User> {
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
      where: { email },
      select: ['id', 'email', 'username', 'password', 'roles', 'isActive']
    })
    if (!user) throw new NotFoundException(`User with email ${email} not found`);
    return user;
  }

  async update(id: number, updateUserDto: UpdateUserDto) {
    const user = await this.findUserOrThrow(id);

    if (updateUserDto.password) {
      updateUserDto.password = await bcrypt.hash(updateUserDto.password, 10);
    }

    Object.assign(user, updateUserDto);
    const { password, ...result } = await this.usersRepository.save(user);
    return result;
  }

  async remove(id: number) {
    const user = await this.findUserOrThrow(id);
    return this.usersRepository.softRemove(user);
  }

  async restore(id: number): Promise<User> {
    const user = await this.usersRepository.findOne({
      withDeleted: true,
      where: { id }
    });
    if (!user) throw new NotFoundException(`Deleted user #${id} not found`);
    await this.usersRepository.restore(id);
    return this.findOne(id);
  }
}
