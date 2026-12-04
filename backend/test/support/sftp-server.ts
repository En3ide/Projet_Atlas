import { createHash, generateKeyPairSync } from 'node:crypto';
import {
  closeSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readSync,
  readdirSync,
  realpathSync,
  statSync,
  unlinkSync,
  writeSync,
} from 'node:fs';
import type { Stats } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { resolve, sep } from 'node:path';
import { Server, utils } from 'ssh2';
import type { Connection, SFTPWrapper } from 'ssh2';

/**
 * Cette fonction lance un NAS SFTP de test limité à un dossier temporaire
 *
 * @param directory La racine autorisée pour les fichiers du serveur de test
 * @returns La connexion de test et la fonction qui la ferme
 */
export async function startSftpServer(directory: string) {
  const credentials = {
    username: 'atlas-nas-test',
    password: 'Only-SFTP-test-password',
  };
  const connections = new Set<Connection>();
  const authentications: string[] = [];
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  const parsed = utils.parseKey(privateKey);
  if (parsed instanceof Error || Array.isArray(parsed))
    throw new Error('Clé de test invalide');
  const fingerprint =
    'SHA256:' +
    createHash('sha256')
      .update(parsed.getPublicSSH())
      .digest('base64')
      .replace(/=+$/, '');
  const attrs = (stats: Stats) => ({
    mode: stats.mode,
    uid: stats.uid,
    gid: stats.gid,
    size: stats.size,
    atime: Math.floor(stats.atimeMs / 1000),
    mtime: Math.floor(stats.mtimeMs / 1000),
  });
  function safePath(path: string) {
    const full = resolve(path);
    if (full !== directory && !full.startsWith(directory + sep))
      throw Object.assign(new Error('Outside fixture'), { code: 'EACCES' });
    return full;
  }
  function serve(sftp: SFTPWrapper) {
    let counter = 0;
    const handles = new Map<
      string,
      { fd?: number; path: string; read?: boolean }
    >();
    const handle = (record: { fd?: number; path: string }) => {
      const buffer = Buffer.alloc(4);
      buffer.writeUInt32BE(++counter);
      handles.set(buffer.toString('hex'), record);
      return buffer;
    };
    const get = (buffer: Buffer) => {
      const record = handles.get(buffer.toString('hex'));
      if (!record) throw new Error('Invalid handle');
      return record;
    };
    const attempt = (id: number, work: () => void) => {
      try {
        work();
      } catch (reason) {
        const code = (reason as NodeJS.ErrnoException).code;
        sftp.status(id, code === 'ENOENT' ? 2 : code === 'EACCES' ? 3 : 4);
      }
    };
    sftp.on('REALPATH', (id: number, path: string) =>
      attempt(id, () => {
        const full = safePath(realpathSync(safePath(path)));
        sftp.name(id, [
          { filename: full, longname: '', attrs: attrs(statSync(full)) },
        ]);
      }),
    );
    sftp.on('STAT', (id: number, path: string) =>
      attempt(id, () => sftp.attrs(id, attrs(statSync(safePath(path))))),
    );
    sftp.on('LSTAT', (id: number, path: string) =>
      attempt(id, () => sftp.attrs(id, attrs(lstatSync(safePath(path))))),
    );
    sftp.on('FSTAT', (id: number, token: Buffer) =>
      attempt(id, () => sftp.attrs(id, attrs(fstatSync(get(token).fd!)))),
    );
    sftp.on('OPENDIR', (id: number, path: string) =>
      attempt(id, () => {
        const full = safePath(path);
        readdirSync(full);
        sftp.handle(id, handle({ path: full }));
      }),
    );
    sftp.on('READDIR', (id: number, token: Buffer) =>
      attempt(id, () => {
        const record = get(token);
        if (record.read) {
          sftp.status(id, 1);
          return;
        }
        record.read = true;
        const files = readdirSync(record.path).map((filename) => ({
          filename,
          longname: filename,
          attrs: attrs(lstatSync(resolve(record.path, filename))),
        }));
        if (files.length) sftp.name(id, files);
        else sftp.status(id, 1);
      }),
    );
    sftp.on('OPEN', (id: number, path: string, flags: number) =>
      attempt(id, () => {
        const full = safePath(path);
        const fd = openSync(full, utils.sftp.flagsToString(flags)!, 0o600);
        sftp.handle(id, handle({ path: full, fd }));
      }),
    );
    sftp.on(
      'READ',
      (id: number, token: Buffer, offset: number, length: number) =>
        attempt(id, () => {
          const buffer = Buffer.alloc(length);
          const bytes = readSync(get(token).fd!, buffer, 0, length, offset);
          if (bytes) sftp.data(id, buffer.subarray(0, bytes));
          else sftp.status(id, 1);
        }),
    );
    sftp.on(
      'WRITE',
      (id: number, token: Buffer, offset: number, data: Buffer) =>
        attempt(id, () => {
          let total = 0;
          while (total < data.length)
            total += writeSync(
              get(token).fd!,
              data,
              total,
              data.length - total,
              offset + total,
            );
          sftp.status(id, 0);
        }),
    );
    sftp.on('CLOSE', (id: number, token: Buffer) =>
      attempt(id, () => {
        const record = get(token);
        if (record.fd !== undefined) closeSync(record.fd);
        handles.delete(token.toString('hex'));
        sftp.status(id, 0);
      }),
    );
    sftp.on('MKDIR', (id: number, path: string) =>
      attempt(id, () => {
        mkdirSync(safePath(path));
        sftp.status(id, 0);
      }),
    );
    sftp.on('REMOVE', (id: number, path: string) =>
      attempt(id, () => {
        unlinkSync(safePath(path));
        sftp.status(id, 0);
      }),
    );
    sftp.on('error', () => {});
    sftp.on('close', () => {
      for (const record of handles.values())
        if (record.fd !== undefined) closeSync(record.fd);
      handles.clear();
    });
  }
  const server = new Server({ hostKeys: [privateKey] }, (connection) => {
    connections.add(connection);
    connection.on('error', () => {});
    connection.on('close', () => connections.delete(connection));
    connection.on('authentication', (context) => {
      if (context.method === 'password') authentications.push(context.username);
      if (
        context.method === 'password' &&
        context.username === credentials.username &&
        context.password === credentials.password
      )
        context.accept();
      else context.reject(['password']);
    });
    connection.on('ready', () =>
      connection.on('session', (accept) =>
        accept().on('sftp', (acceptSftp) => serve(acceptSftp())),
      ),
    );
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    host: '127.0.0.1',
    port: (server.address() as AddressInfo).port,
    fingerprint,
    ...credentials,
    authentications,
    async close() {
      for (const connection of connections) connection.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
