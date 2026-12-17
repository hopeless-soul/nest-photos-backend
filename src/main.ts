import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

let app;

async function bootstrap() {
  if (app) return app;

  app = await NestFactory.create(AppModule);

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

  await app.init(); // use init() instead of listen() for serverless

  return app;
}

// ✅ Local development
if (process.env.NODE_ENV !== 'production') {
  bootstrap().then(app => app.listen(process.env.PORT ?? 3000));
}

// ✅ Vercel serverless handler
export default async (req: any, res: any) => {
  const app = await bootstrap();
  const expressInstance = app.getHttpAdapter().getInstance();
  expressInstance(req, res);
};