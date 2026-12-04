import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DatabaseSync } from 'node:sqlite';
import {
  chmodSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  readonly db: DatabaseSync;
  readonly setupToken: string;
  readonly storageDirectory: string | null;
  constructor(config: ConfigService) {
    const path =
      config.get<string>('ATLAS_DB_PATH') ||
      resolve(__dirname, '../../data/atlas.sqlite');
    this.storageDirectory = path === ':memory:' ? null : dirname(resolve(path));
    if (path !== ':memory:')
      mkdirSync(dirname(resolve(path)), { recursive: true, mode: 0o700 });
    if (!config.get<string>('ATLAS_DB_PATH')) {
      const ignorePath = resolve(dirname(path), '.gitignore');
      if (!existsSync(ignorePath))
        writeFileSync(ignorePath, '*\n', { mode: 0o600, flag: 'wx' });
    }
    this.db = new DatabaseSync(path);
    if (path !== ':memory:') chmodSync(path, 0o600);
    this.db
      .exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS migrations(version INTEGER PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT NOT NULL, username TEXT NOT NULL UNIQUE COLLATE NOCASE, password_hash TEXT NOT NULL, role TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, permissions TEXT NOT NULL, preferences TEXT NOT NULL DEFAULT '{}');
      CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS app_settings(id INTEGER PRIMARY KEY CHECK(id=1), values_json TEXT NOT NULL DEFAULT '{}');
      CREATE TABLE IF NOT EXISTS nas_settings(id INTEGER PRIMARY KEY CHECK(id=1), config_json TEXT NOT NULL, password_cipher TEXT NOT NULL);
      INSERT OR IGNORE INTO app_settings(id) VALUES(1);
      INSERT OR IGNORE INTO migrations(version) VALUES(1);`);
    //on reprend aussi une base créée avec l’ancien champ e-mail
    const columns = this.db.prepare('PRAGMA table_info(users)').all();
    if (
      columns.some((column) => column.name === 'email') &&
      !columns.some((column) => column.name === 'username')
    )
      this.db.exec('ALTER TABLE users RENAME COLUMN email TO username');
    this.db.exec('INSERT OR IGNORE INTO migrations(version) VALUES(2)');
    this.db.exec('INSERT OR IGNORE INTO migrations(version) VALUES(3)');
    let token = config.get<string>('ATLAS_SETUP_TOKEN') || '';
    if (
      !token &&
      path !== ':memory:' &&
      !this.db.prepare('SELECT id FROM users LIMIT 1').get()
    ) {
      const tokenPath = resolve(dirname(path), 'initial-admin-token');
      token = existsSync(tokenPath)
        ? readFileSync(tokenPath, 'utf8').trim()
        : randomBytes(32).toString('hex');
      writeFileSync(tokenPath, token + '\n', { mode: 0o600 });
      chmodSync(tokenPath, 0o600);
    }
    this.setupToken = token || randomBytes(32).toString('hex');
  }
  //on garde les écritures liées dans une même transaction
  transaction<T>(work: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  onModuleDestroy() {
    this.db.close();
  }
}
