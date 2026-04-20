import { Column, CreateDateColumn, DeleteDateColumn, Entity, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn, VersionColumn } from "typeorm";
import { Role } from "../enums/role.enum";
import { Photo } from '../../photos/entities/photo.entity';

@Entity()
export class User {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ length: 100, unique: true })
    email: string;

    @Column({ length: 50, unique: true })
    username: string;

    @Column({ select: false }) // exclude password from query results by default
    password: string;

    @Column({ type: 'enum', enum: Role, array: true, default: [Role.USER] })
    roles: Role[];

    @Column({ default: true })
    isActive: boolean;

    @Column({ length: 500, nullable: true, default: null })
    avatarUrl: string;

    @Column({ type: 'text', nullable: true, default: null })
    bio: string;

    @OneToMany(() => Photo, photo => photo.author)
    photos: Photo[];

    @CreateDateColumn() createdAt: Date;
    @UpdateDateColumn() updatedAt: Date;
    @DeleteDateColumn() deletedAt: Date | null;
    @VersionColumn() version: number;
}
