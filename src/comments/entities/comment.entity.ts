
import { Column, CreateDateColumn, DeleteDateColumn, Entity, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";
import { Photo } from '../../photos/entities/photo.entity';
import { User } from '../../users/entities/user.entity';

@Entity()
export class Comment {
    @PrimaryGeneratedColumn()
    id: number;

    @Column('text')
    body: string;

    @ManyToOne(() => Photo, (photo) => photo.comments, { onDelete: 'CASCADE' })
    photo: Photo;

    @Column()
    photoId: number;

    @ManyToOne(() => User, { eager: false })
    author: User;

    @Column()
    authorId: number;

    @CreateDateColumn() createdAt: Date;
    @UpdateDateColumn() updatedAt: Date;
    @DeleteDateColumn() deletedAt: Date | null; 
}