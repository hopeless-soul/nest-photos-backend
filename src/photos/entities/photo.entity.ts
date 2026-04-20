import { Column, CreateDateColumn, DeleteDateColumn, Entity, ManyToOne, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn, VersionColumn } from "typeorm";
import { Comment } from "../../comments/entities/comment.entity";
import { User } from '../../users/entities/user.entity';

@Entity()
export class Photo {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ length: 500 })
    title: string;

    @Column('text')
    description: string;

    @Column('text')
    url: string;

    @Column('boolean')
    isPublished: boolean;

    @ManyToOne(() => User, (user) => user.photos, { onDelete: 'CASCADE' })
    author: User;

    @OneToMany(() => Comment, (comment) => comment.photo, { eager: true })
    comments: Comment[];

    @CreateDateColumn() createdAt: Date;
    @UpdateDateColumn() updatedAt: Date;
    @DeleteDateColumn() deletedAt: Date | null; // enables soft delete
    @VersionColumn() version: number;
}
