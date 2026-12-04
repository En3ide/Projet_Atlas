import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { join, posix } from 'node:path';
import { DatabaseService } from '../access/database.service';
import type { NasConfig, NasCredentials } from './nas.types';
import { hasControlCharacters } from './nas.validation';

const defaults: NasConfig = {
  host: '',
  port: 22,
  username: '',
  rootPath: '/',
  fingerprint: '',
};

@Injectable()
export class NasConfigService {
  private memoryKey = randomBytes(32);
  constructor(private readonly database: DatabaseService) {}

  private row() {
    return this.database.db
      .prepare(
        'SELECT config_json, password_cipher FROM nas_settings WHERE id=1',
      )
      .get();
  }

  get() {
    const row = this.row();
    return {
      ...defaults,
      ...(row ? (JSON.parse(String(row.config_json)) as NasConfig) : {}),
      protocol: 'sftp' as const,
      passwordSaved: !!row,
      configured: !!row,
    };
  }

  endpoint(body: unknown): Pick<NasConfig, 'host' | 'port'> {
    if (!body || typeof body !== 'object' || Array.isArray(body))
      throw new BadRequestException('Configuration NAS invalide.');
    const { host, port } = body as Record<string, unknown>;
    if (
      typeof host !== 'string' ||
      host.length > 253 ||
      (!isIP(host) &&
        !host
          .split('.')
          .every((label) =>
            /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label),
          ))
    )
      throw new BadRequestException(
        'Indique une adresse IP ou un nom d’hôte, sans protocole ni chemin.',
      );
    if (!Number.isInteger(port) || Number(port) < 1 || Number(port) > 65535)
      throw new BadRequestException('Port SFTP invalide.');
    return { host, port: Number(port) };
  }

  private validate(body: unknown) {
    const endpoint = this.endpoint(body);
    const data = body as Record<string, unknown>;
    if (
      Object.keys(data).some(
        (key) =>
          ![
            'host',
            'port',
            'username',
            'rootPath',
            'fingerprint',
            'password',
          ].includes(key),
      )
    )
      throw new BadRequestException('Champ NAS inconnu.');
    if (
      typeof data.username !== 'string' ||
      !data.username.trim() ||
      data.username.length > 128 ||
      hasControlCharacters(data.username)
    )
      throw new BadRequestException('Identifiant NAS invalide.');
    if (
      typeof data.rootPath !== 'string' ||
      !data.rootPath.startsWith('/') ||
      data.rootPath.length > 4096 ||
      hasControlCharacters(data.rootPath) ||
      data.rootPath.includes('\\')
    )
      throw new BadRequestException(
        'Le dossier partagé doit être un chemin absolu sur le NAS.',
      );
    if (
      typeof data.fingerprint !== 'string' ||
      !/^SHA256:[A-Za-z0-9+/]{43}$/.test(data.fingerprint)
    )
      throw new BadRequestException('Renseigne l’empreinte SHA256 du NAS.');
    if (
      data.password !== undefined &&
      (typeof data.password !== 'string' ||
        Buffer.byteLength(data.password) > 4096)
    )
      throw new BadRequestException('Mot de passe NAS invalide.');
    return {
      config: {
        ...endpoint,
        username: data.username.trim(),
        rootPath: posix.normalize(data.rootPath),
        fingerprint: data.fingerprint,
      },
      password: data.password as string | undefined,
    };
  }

  /**
   * Cette fonction récupère la clé locale qui protège le mot de passe du NAS
   *
   * @param create Permet de créer la clé lors du premier enregistrement
   * @returns La clé de chiffrement, conservée séparément de la base
   */
  private key(create = false): Buffer {
    if (!this.database.storageDirectory) return this.memoryKey;
    const path = join(this.database.storageDirectory, 'nas-secret.key');
    if (!existsSync(path)) {
      if (!create)
        throw new ServiceUnavailableException(
          'La clé locale du NAS est absente. Restaure nas-secret.key ou saisis de nouveau le mot de passe.',
        );
      try {
        writeFileSync(path, randomBytes(32), { flag: 'wx', mode: 0o600 });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      }
    }
    const key = readFileSync(path);
    if (key.length !== 32)
      throw new ServiceUnavailableException(
        'La clé locale du NAS est invalide.',
      );
    chmodSync(path, 0o600);
    return key;
  }

  private encrypt(password: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key(true), iv);
    const encrypted = Buffer.concat([
      cipher.update(password, 'utf8'),
      cipher.final(),
    ]);
    return [iv, cipher.getAuthTag(), encrypted]
      .map((part) => part.toString('base64'))
      .join('.');
  }

  private decrypt(value: string) {
    const key = this.key();
    try {
      const [iv, tag, encrypted] = value
        .split('.')
        .map((part) => Buffer.from(part, 'base64'));
      const decipher = createDecipheriv('aes-256-gcm', key, iv!);
      decipher.setAuthTag(tag!);
      return Buffer.concat([
        decipher.update(encrypted!),
        decipher.final(),
      ]).toString('utf8');
    } catch {
      throw new ServiceUnavailableException(
        'Le mot de passe NAS ne peut pas être déchiffré. Vérifie la clé locale ou saisis-le de nouveau.',
      );
    }
  }

  private canReuse(config: NasConfig) {
    const saved = this.get();
    return (
      saved.configured &&
      saved.host === config.host &&
      saved.port === config.port &&
      saved.username === config.username
    );
  }

  credentials(body?: unknown): NasCredentials {
    if (body === undefined) {
      const row = this.row();
      if (!row)
        throw new ServiceUnavailableException(
          'Configure d’abord le NAS dans les paramètres.',
        );
      return {
        ...(JSON.parse(String(row.config_json)) as NasConfig),
        password: this.decrypt(String(row.password_cipher)),
      };
    }
    const { config, password } = this.validate(body);
    if (password) return { ...config, password };
    if (!this.canReuse(config))
      throw new BadRequestException(
        'Saisis le mot de passe pour ce NAS et cet identifiant.',
      );
    return {
      ...config,
      password: this.decrypt(String(this.row()!.password_cipher)),
    };
  }

  save(body: unknown) {
    const { config, password } = this.validate(body);
    if (!password && !this.canReuse(config))
      throw new BadRequestException(
        'Saisis le mot de passe pour ce NAS et cet identifiant.',
      );
    const encrypted = password
      ? this.encrypt(password)
      : String(this.row()!.password_cipher);
    this.database.db
      .prepare(
        'INSERT INTO nas_settings(id,config_json,password_cipher) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET config_json=excluded.config_json,password_cipher=excluded.password_cipher',
      )
      .run(JSON.stringify(config), encrypted);
    return this.get();
  }

  clear() {
    this.database.db.prepare('DELETE FROM nas_settings WHERE id=1').run();
  }
}
