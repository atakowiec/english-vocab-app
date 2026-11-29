import { DataSource } from 'typeorm';
import { buildDataSourceOptions, loadEnvFile, readDbEnv } from './database';

/**
 * Entry point for the TypeORM CLI (migrations): `typeorm -d dist/src/config/data-source.js ...`.
 * Only this file opens a connection on import, so the app never imports it.
 */
loadEnvFile();

export default new DataSource(buildDataSourceOptions(readDbEnv()));
