import { ConfigService } from '@nestjs/config';
import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { Photo } from '../photos/entities/photo.entity';
import { User } from '../users/entities/user.entity';
import { Comment } from '../comments/entities/comment.entity';
import { Like } from '../likes/entities/like.entity';
import { Bookmark } from '../bookmarks/entities/bookmark.entity';

export const databaseConfig = (config: ConfigService): TypeOrmModuleOptions => ({
  type: 'postgres',

  host: config.get<string>('DB_HOST'),
  port: config.get<number>('DB_PORT'),
  username: config.get<string>('DB_USERNAME'),
  password: config.get<string>('DB_PASSWORD'),
  database: config.get<string>('DB_NAME'),

  // entities: [__dirname + '/../**/*.entity{.ts,.js}'],
  // migrations:  [__dirname + '/../migrations/*{.ts,.js}'],
  entities: [Photo, User, Comment, Like, Bookmark],
  autoLoadEntities: true,
  synchronize: config.get('DB_SYNC') === 'true', // set DB_SYNC=false in production
  // dropSchema: config.get('NODE_ENV') === 'development', // Drop schema on dev startup to clear corrupted data  

  logging: config.get('NODE_ENV') === 'development',
  ssl: config.get('DB_SSL') === 'true' ? { rejectUnauthorized: false } : false, // opt-in (e.g. Neon); Railway internal DB needs none
});

