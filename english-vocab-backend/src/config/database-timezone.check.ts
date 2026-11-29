import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { AppEnv } from './env.validation';

/**
 * The app writes UTC (driver option timezone: 'Z'), but database-side defaults such as
 * CURRENT_TIMESTAMP use the database session's time zone. Both must agree, or created/updated
 * timestamps are off by hours. Refuses to start in production when they don't, warns otherwise.
 */
@Injectable()
export class DatabaseTimezoneCheck implements OnApplicationBootstrap {
  private readonly logger = new Logger(DatabaseTimezoneCheck.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly config: ConfigService<AppEnv, true>,
  ) {}

  async onApplicationBootstrap() {
    const [row] = await this.dataSource.query<{ diff: string | number }[]>(
      'SELECT TIMESTAMPDIFF(MINUTE, UTC_TIMESTAMP(), NOW()) AS diff',
    );
    const minutes = Number(row?.diff ?? 0);
    if (minutes === 0) return;

    const message =
      `The database session time zone is UTC${minutes > 0 ? '+' : ''}${minutes / 60}h, but the app stores UTC. ` +
      'Run MySQL with --default-time-zone=+00:00 (see docker-compose.yml).';
    if (this.config.get('NODE_ENV', { infer: true }) === 'production') throw new Error(message);
    this.logger.warn(message);
  }
}
