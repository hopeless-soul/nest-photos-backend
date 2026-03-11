import { ConfigService } from '@nestjs/config';
import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { Photo } from '../photos/entities/photo.entity';

export const databaseConfig = (config: ConfigService): TypeOrmModuleOptions => ({
  type: 'postgres',
  host: config.get<string>('DB_HOST'),
  port: config.get<number>('DB_PORT'),
  username: config.get<string>('DB_USERNAME'),
  password: config.get<string>('DB_PASSWORD'),
  database: config.get<string>('DB_NAME'),
  // entities: [__dirname + '/../**/*.entity{.ts,.js}'],
  entities: [Photo], // Specifies allowed entities explicitly for the connection

  synchronize: true,
  logging: true,
  
  // migrations:  [__dirname + '/../migrations/*{.ts,.js}'],
  // synchronize: config.get('NODE_ENV') !== 'production', // ⚠️ never true in prod
  // logging:     config.get('NODE_ENV') === 'development',
  // ssl: config.get('NODE_ENV') === 'production' ? { rejectUnauthorized: false } : false,

  // entities: [Photo],
});

