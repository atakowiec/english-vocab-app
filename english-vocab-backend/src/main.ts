import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';
import { HttpGqlExceptionFilter } from './exception/gql.filter';
import { AppEnv } from './config/env.validation';
import { createValidationPipe } from './config/validation';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get<ConfigService<AppEnv, true>>(ConfigService);

  app.enableCors({
    origin: config.get('CORS_ORIGINS', { infer: true }),
  });
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new HttpGqlExceptionFilter());
  await app.listen(config.get('PORT', { infer: true }));
}
bootstrap();
