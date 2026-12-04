import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GatewayTimeoutException,
  HttpException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { posix } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Request, Response } from 'express';
import { Client } from 'ssh2';
import type { SFTPWrapper, Stats } from 'ssh2';
import { NasConfigService } from './nas-config.service';
import type { NasCredentials, NasFile } from './nas.types';
import { hasControlCharacters } from './nas.validation';

export const MAX_NAS_UPLOAD = 100 * 1024 * 1024;
const MAX_ENTRIES = 5000;
type Session = { sftp: SFTPWrapper; root: string };

@Injectable()
export class NasService implements OnModuleDestroy {
  private readonly clients = new Set<Client>();
  constructor(private readonly config: NasConfigService) {}

  private error(reason: unknown): Error {
    if (reason instanceof HttpException) return reason;
    const error = reason as { code?: string | number; level?: string };
    if (error?.code === 2)
      return new NotFoundException('Ce fichier ou ce dossier n’existe plus.');
    if (error?.code === 3)
      return new ForbiddenException(
        'Le compte NAS n’a pas les droits nécessaires sur ce dossier.',
      );
    if (error?.code === 11)
      return new ConflictException('Un élément porte déjà ce nom.');
    if (error?.level === 'client-authentication')
      return new BadGatewayException('Identifiant ou mot de passe NAS refusé.');
    return new BadGatewayException(
      'Accès au NAS impossible. Vérifie l’adresse, le service SFTP et les droits du compte NAS.',
    );
  }

  /**
   * Cette fonction ouvre une connexion SFTP le temps d’une opération
   *
   * @param credentials La connexion enregistrée ou en cours de test
   * @param work L’opération à effectuer sur le NAS
   * @param timeout Le délai maximal de l’opération
   * @returns Le résultat renvoyé par le NAS
   */
  private connect<T>(
    credentials: NasCredentials,
    work: (sftp: SFTPWrapper) => Promise<T>,
    timeout = 30_000,
  ): Promise<T> {
    if (this.clients.size >= 8)
      throw new ServiceUnavailableException(
        'Le NAS traite déjà plusieurs transferts. Réessaie dans un instant.',
      );
    return new Promise<T>((resolve, reject) => {
      const client = new Client();
      this.clients.add(client);
      let done = false;
      let wrongKey = false;
      const finish = (error?: unknown, result?: T) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        this.clients.delete(client);
        client.destroy();
        if (error)
          reject(
            wrongKey
              ? new BadGatewayException(
                  'L’empreinte du NAS a changé ou ne correspond pas. Vérifie sa clé avant de te reconnecter.',
                )
              : this.error(error),
          );
        else resolve(result as T);
      };
      const timer = setTimeout(
        () =>
          finish(
            new GatewayTimeoutException(
              'Le NAS n’a pas répondu dans le délai prévu.',
            ),
          ),
        timeout,
      );
      client.on('error', finish);
      client.on('close', () =>
        finish(
          new BadGatewayException('La connexion au NAS a été interrompue.'),
        ),
      );
      client.on('ready', () => {
        client.sftp((error, sftp) => {
          if (error) return finish(error);
          work(sftp).then((result) => finish(undefined, result), finish);
        });
      });
      try {
        client.connect({
          host: credentials.host,
          port: credentials.port,
          username: credentials.username,
          password: credentials.password,
          readyTimeout: 10_000,
          keepaliveInterval: 15_000,
          keepaliveCountMax: 3,
          hostVerifier: (key: Buffer) => {
            const fingerprint =
              'SHA256:' +
              createHash('sha256')
                .update(key)
                .digest('base64')
                .replace(/=+$/, '');
            wrongKey = fingerprint !== credentials.fingerprint;
            return !wrongKey;
          },
        });
      } catch (error) {
        finish(error);
      }
    });
  }

  //on relève seulement la clé du serveur, sans lui envoyer le mot de passe
  fingerprint(body: unknown): Promise<{ fingerprint: string }> {
    const endpoint = this.config.endpoint(body);
    if (this.clients.size >= 8)
      throw new ServiceUnavailableException('Trop de connexions NAS en cours.');
    return new Promise((resolve, reject) => {
      const client = new Client();
      this.clients.add(client);
      let done = false;
      const finish = (error?: unknown, fingerprint?: string) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        this.clients.delete(client);
        if (fingerprint) {
          queueMicrotask(() => client.destroy());
          resolve({ fingerprint });
        } else reject(this.error(error));
        if (!fingerprint) client.destroy();
      };
      const timer = setTimeout(
        () => finish(new GatewayTimeoutException('Le NAS ne répond pas.')),
        12_000,
      );
      client.on('error', (error) => finish(error));
      client.on('close', () => finish(new Error('closed')));
      try {
        client.connect({
          ...endpoint,
          username: 'atlas-host-key-check',
          readyTimeout: 10_000,
          authHandler: () => false,
          hostVerifier: (key: Buffer) => {
            const fingerprint =
              'SHA256:' +
              createHash('sha256')
                .update(key)
                .digest('base64')
                .replace(/=+$/, '');
            //on termine après l’échange de clé ; aucune authentification n’est lancée
            finish(undefined, fingerprint);
            return false;
          },
        });
      } catch (error) {
        finish(error);
      }
    });
  }

  private realpath(sftp: SFTPWrapper, path: string): Promise<string> {
    return new Promise((resolve, reject) =>
      sftp.realpath(path, (error, value) =>
        error ? reject(error) : resolve(posix.normalize(value)),
      ),
    );
  }
  private stat(sftp: SFTPWrapper, path: string): Promise<Stats> {
    return new Promise((resolve, reject) =>
      sftp.stat(path, (error, value) =>
        error ? reject(error) : resolve(value),
      ),
    );
  }

  private async session<T>(
    work: (session: Session) => Promise<T>,
    credentials = this.config.credentials(),
    timeout = 30_000,
  ) {
    return this.connect(
      credentials,
      async (sftp) => {
        const root = await this.realpath(sftp, credentials.rootPath);
        if (!(await this.stat(sftp, root)).isDirectory())
          throw new BadRequestException(
            'Le dossier partagé configuré n’est pas un dossier.',
          );
        return work({ sftp, root });
      },
      timeout,
    );
  }

  private virtualPath(value: unknown = '/') {
    if (
      typeof value !== 'string' ||
      value.length > 4096 ||
      hasControlCharacters(value) ||
      value.includes('\\') ||
      value.split('/').includes('..')
    )
      throw new BadRequestException('Chemin NAS invalide.');
    return posix.normalize('/' + value);
  }

  private name(value: unknown) {
    if (
      typeof value !== 'string' ||
      !value ||
      Buffer.byteLength(value) > 255 ||
      ['.', '..'].includes(value) ||
      hasControlCharacters(value) ||
      /[/\\]/.test(value)
    )
      throw new BadRequestException('Nom de fichier ou de dossier invalide.');
    return value;
  }

  //on vérifie aussi le chemin réel pour qu’un lien symbolique ne sorte pas du partage
  private async resolve(session: Session, value: unknown) {
    const path = await this.realpath(
      session.sftp,
      posix.join(session.root, this.virtualPath(value)),
    );
    if (
      session.root !== '/' &&
      path !== session.root &&
      !path.startsWith(session.root + '/')
    )
      throw new ForbiddenException('Ce chemin sort du dossier partagé.');
    return path;
  }

  async test(body: unknown) {
    await this.session(
      (session) =>
        new Promise<void>((resolve, reject) =>
          session.sftp.opendir(session.root, (error, handle) => {
            if (error) reject(error);
            else
              session.sftp.close(handle, (error) =>
                error ? reject(error) : resolve(),
              );
          }),
        ),
      this.config.credentials(body),
    );
    return {
      connected: true,
      message: 'Connexion SFTP réussie. Le dossier partagé est accessible.',
    };
  }

  async list(value: unknown) {
    const path = this.virtualPath(value);
    return this.session(async (session) => {
      const remote = await this.resolve(session, path);
      if (!(await this.stat(session.sftp, remote)).isDirectory())
        throw new BadRequestException('Ce chemin n’est pas un dossier.');
      const entries = await new Promise<import('ssh2').FileEntryWithStats[]>(
        (resolve, reject) =>
          session.sftp.readdir(remote, (error, files) =>
            error ? reject(error) : resolve(files),
          ),
      );
      const safe = entries.filter(
        (entry) =>
          !['.', '..'].includes(entry.filename) &&
          !hasControlCharacters(entry.filename) &&
          !/[/\\]/.test(entry.filename),
      );
      const files: NasFile[] = safe.slice(0, MAX_ENTRIES).map((entry) => ({
        name: entry.filename,
        type: entry.attrs.isDirectory()
          ? 'directory'
          : entry.attrs.isFile()
            ? 'file'
            : entry.attrs.isSymbolicLink()
              ? 'link'
              : 'other',
        size: entry.attrs.size,
        modified: Number.isFinite(entry.attrs.mtime)
          ? new Date(entry.attrs.mtime * 1000).toISOString()
          : null,
      }));
      return {
        path,
        files,
        truncated: safe.length > MAX_ENTRIES,
        maxUploadBytes: MAX_NAS_UPLOAD,
      };
    });
  }

  async download(value: unknown, response: Response) {
    return this.session(
      async (session) => {
        const path = await this.resolve(session, value);
        const stats = await this.stat(session.sftp, path);
        if (!stats.isFile())
          throw new BadRequestException(
            'Seuls les fichiers peuvent être téléchargés.',
          );
        response.attachment(posix.basename(path));
        response.setHeader('Content-Type', 'application/octet-stream');
        response.setHeader('X-Content-Type-Options', 'nosniff');
        response.setHeader('Content-Length', stats.size);
        await pipeline(session.sftp.createReadStream(path), response);
      },
      undefined,
      300_000,
    );
  }

  async upload(value: unknown, filename: unknown, request: Request) {
    const name = this.name(filename);
    const length = request.headers['content-length'];
    if (length && (!/^\d+$/.test(length) || Number(length) > MAX_NAS_UPLOAD))
      throw new PayloadTooLargeException(
        'La limite d’envoi est de 100 Mio par fichier.',
      );
    if (
      request.headers['content-type']?.split(';')[0] !==
      'application/octet-stream'
    )
      throw new BadRequestException(
        'Le fichier doit être envoyé comme un flux binaire.',
      );
    return this.session(
      async (session) => {
        const parent = await this.resolve(session, value);
        if (!(await this.stat(session.sftp, parent)).isDirectory())
          throw new BadRequestException(
            'Le dossier de destination est invalide.',
          );
        if (request.aborted || request.destroyed)
          throw new BadGatewayException('L’envoi du fichier a été interrompu.');
        const target = posix.join(parent, name);
        const exists = await new Promise<boolean>((resolve, reject) =>
          session.sftp.lstat(target, (error) => {
            if (!error) resolve(true);
            else if ((error as Error & { code?: number }).code === 2)
              resolve(false);
            else reject(error);
          }),
        );
        if (exists)
          throw new ConflictException(
            'Un élément porte déjà ce nom. Choisis un autre nom pour ton fichier.',
          );
        let bytes = 0;
        let created = false;
        const output = session.sftp.createWriteStream(target, {
          flags: 'wx',
          mode: 0o600,
        });
        output.once('open', () => {
          created = true;
        });
        const limit = new Transform({
          transform(chunk: Buffer, _encoding, callback) {
            bytes += chunk.length;
            callback(
              bytes > MAX_NAS_UPLOAD
                ? new PayloadTooLargeException(
                    'La limite d’envoi est de 100 Mio par fichier.',
                  )
                : null,
              chunk,
            );
          },
        });
        try {
          const abort = () => limit.destroy(new Error('Upload interrupted'));
          request.once('aborted', abort);
          request.once('error', abort);
          request.pipe(limit);
          try {
            await pipeline(limit, output);
          } finally {
            request.unpipe(limit);
            request.off('aborted', abort);
            request.off('error', abort);
            request.resume();
          }
          return { name, bytes };
        } catch (error) {
          if (created)
            await new Promise<void>((resolve) =>
              session.sftp.unlink(target, () => resolve()),
            );
          throw error;
        }
      },
      undefined,
      300_000,
    );
  }

  async mkdir(value: unknown, folder: unknown) {
    const name = this.name(folder);
    return this.session(async (session) => {
      const parent = await this.resolve(session, value);
      await new Promise<void>((resolve, reject) =>
        session.sftp.mkdir(
          posix.join(parent, name),
          { mode: 0o700 },
          (error) => (error ? reject(error) : resolve()),
        ),
      );
      return { name };
    });
  }

  onModuleDestroy() {
    for (const client of this.clients) client.destroy();
  }
}
