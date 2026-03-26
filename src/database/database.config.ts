import { ConfigService } from '@nestjs/config';
import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { Photo } from '../photos/entities/photo.entity';
import { User } from '../users/entities/user.entity';
import { Comment } from '../comments/entities/comment.entity';
import { Like } from '../likes/entities/like.entity';
import { Bookmark } from '../bookmarks/entities/bookmark.entity';

export const databaseConfig = (config: ConfigService): TypeOrmModuleOptions => ({
  type: 'postgres',
  url: config.get<string>('DATABASE_URL'),
  host: config.get<string>('DB_HOST'),
  port: config.get<number>('DB_PORT'),
  username: config.get<string>('DB_USERNAME'),
  password: config.get<string>('DB_PASSWORD'),
  database: config.get<string>('DB_NAME'),
  // entities: [__dirname + '/../**/*.entity{.ts,.js}'],
  entities: [Photo, User, Comment, Like, Bookmark],
  
  synchronize: false,  // For prod + vercel
  // synchronize: config.get<boolean>('DB_SYNC'),
  // synchronize: true,  
  // autoLoadEntities: true,


  
  // dropSchema: config.get('NODE_ENV') === 'development', // Drop schema on dev startup to clear corrupted data  
  logging: true,
  ssl: { rejectUnauthorized: false }, // required for Neon
  
  // migrations:  [__dirname + '/../migrations/*{.ts,.js}'],
  // synchronize: config.get('NODE_ENV') !== 'production', // ⚠️ never true in prod
  // logging:     config.get('NODE_ENV') === 'development',
  // ssl: config.get('NODE_ENV') === 'production' ? { rejectUnauthorized: false } : false,

  // entities: [Photo],
});

