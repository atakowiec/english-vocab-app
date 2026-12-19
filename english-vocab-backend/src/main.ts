import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';
import { HttpGqlExceptionFilter } from './exception/gql.filter';
import { AppEnv } from './config/env.validation';
import { createValidationPipe } from './config/validation';
import { Logger } from 'nestjs-pino';

async function bootstrap() {
  // Logs from startup are held until the pino logger is ready, then written as JSON too.
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  const config = app.get<ConfigService<AppEnv, true>>(ConfigService);

  app.enableCors({
    origin: config.get('CORS_ORIGINS', { infer: true }),
  });
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new HttpGqlExceptionFilter());
  await app.listen(config.get('PORT', { infer: true }));
}
bootstrap();
