import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';

let app;

async function bootstrap() {
  if (app) return app;

  app = await NestFactory.create(AppModule);

  app.enableCors({
    origin: process.env.FRONTEND_URL ?? 'http://localhost:3001',
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  });

  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }));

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