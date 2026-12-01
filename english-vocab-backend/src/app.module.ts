import { Module } from '@nestjs/common';
import { GraphQLModule } from '@nestjs/graphql';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserModule } from './user/user.module';
import { AuthModule } from './auth/auth.module';
import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { ScrapperModule } from './scrapper/scrapper.module';
import { WordsModule } from './words/words.module';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { LearningModule } from './learn-status/learning.module';
import { UserDataModule } from './user-data/user-data.module';
import { AchievementsModule } from './achievements/achievements.module';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ThrottlerModule } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { AppEnv, validateEnv } from './config/env.validation';
import { buildDataSourceOptions } from './config/database';
import { DatabaseTimezoneCheck } from './config/database-timezone.check';

@Module({
  imports: [
    // Must come first so .env is loaded and validated before anything else reads configuration.
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    GraphQLModule.forRootAsync<ApolloDriverConfig>({
      driver: ApolloDriver,
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppEnv, true>) => ({
        path: '/graphql',
        // Development writes the schema to src/schema.gql (the app's codegen reads it); production
        // only builds it in memory (the image has no src/ and runs as a non-root user).
        autoSchemaFile: config.get('NODE_ENV', { infer: true }) === 'production' ? true : 'src/schema.gql',
        // Expose req/res so guards (auth, throttling) can work with GraphQL requests.
        context: ({ req, res }: { req: Request; res: Response }) => ({ req, res }),
        introspection: config.get('NODE_ENV', { infer: true }) !== 'production',
      }),
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppEnv, true>) =>
        buildDataSourceOptions({
          DB_HOST: config.get('DB_HOST', { infer: true }),
          DB_PORT: config.get('DB_PORT', { infer: true }),
          DB_USERNAME: config.get('DB_USERNAME', { infer: true }),
          DB_PASSWORD: config.get('DB_PASSWORD', { infer: true }),
          DB_DATABASE: config.get('DB_DATABASE', { infer: true }),
          DB_SYNCHRONIZE: config.get('DB_SYNCHRONIZE', { infer: true }),
        }),
    }),
    // Default limit for routes that opt into throttling; individual resolvers override it with @Throttle.
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 60 }]),
    EventEmitterModule.forRoot({ global: true }),
    UserModule,
    AuthModule,
    ScrapperModule,
    WordsModule,
    LearningModule,
    UserDataModule,
    AchievementsModule,
  ],
  controllers: [],
  providers: [DatabaseTimezoneCheck],
})
export class AppModule {}
