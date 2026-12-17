import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.use(helmet()); // Adds security headers to responses

  app.enableCors({
    origin: (origin, callback) => {
      const allowed = [
        'http://localhost:3001',
        'http://localhost:4000',
        'https://nest-photos-frontend.vercel.app',
        process.env.FRONTEND_URL,
      ].filter(Boolean);

      // allow requests with no origin (e.g. mobile apps, curl, Postman)
      if (!origin || allowed.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`CORS blocked for origin: ${origin}`));
      }
    },
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  });


  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }));

  // Wire Swagger only in development mode
  const options = new DocumentBuilder()
    .setTitle('NestJS Photos API')
    .setDescription('API for managing photos & conversations with NestJS')
    .setVersion('1.0')
    .build();
  const document = SwaggerModule.createDocument(app, options);
  SwaggerModule.setup('api', app, document);

  // Railway injects PORT; bind to all interfaces so the proxy can reach us
  await app.listen(process.env.PORT ?? 3000, '0.0.0.0');
}

bootstrap();