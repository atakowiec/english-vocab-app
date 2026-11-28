import { Module } from '@nestjs/common';
import { GraphQLModule } from '@nestjs/graphql';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserModule } from './user/user.module';
import { AuthModule } from './auth/auth.module';
import { User } from './user/user.entity';
import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { ScrapperModule } from './scrapper/scrapper.module';
import { WordsModule } from './words/words.module';
import WordStatus from './scrapper/word-status.entity';
import WordEntity from './words/dto/word.entity';
import LearnEntry from './learn-status/entity/learn-entry.entity';
import LearningSession from './learn-status/entity/learning-session.entity';
import WordProgress from './learn-status/entity/word-progress.entity';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { LearningModule } from './learn-status/learning.module';
import { UserDataModule } from './user-data/user-data.module';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { WordReport } from './words/dto/word-report.entity';
import { ThrottlerModule } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { AppEnv, validateEnv } from './config/env.validation';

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
        autoSchemaFile: 'src/schema.gql',
        // Expose req/res so guards (auth, throttling) can work with GraphQL requests.
        context: ({ req, res }: { req: Request; res: Response }) => ({ req, res }),
        introspection: config.get('NODE_ENV', { infer: true }) !== 'production',
      }),
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppEnv, true>) => ({
        type: 'mysql',
        host: config.get('DB_HOST', { infer: true }),
        port: config.get('DB_PORT', { infer: true }),
        username: config.get('DB_USERNAME', { infer: true }),
        password: config.get('DB_PASSWORD', { infer: true }),
        database: config.get('DB_DATABASE', { infer: true }),
        entities: [User, WordStatus, WordEntity, LearnEntry, LearningSession, WordProgress, WordReport],
        // Only for local development; env validation refuses this in production.
        synchronize: config.get('DB_SYNCHRONIZE', { infer: true }),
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
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
