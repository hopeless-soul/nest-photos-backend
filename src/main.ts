import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.enableCors({
    origin: 'http://localhost:3001',        // your Next.js dev server
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,                      // needed for cookies
  });

  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,      // strips unknown fields
    forbidNonWhitelisted: true, // throws on unknown fields instead of silently stripping
    transform: true,      // auto-transforms payloads to DTO class instances
  }));

  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();
