import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/access/database.service';
import { MAX_NAS_UPLOAD } from '../src/nas/nas.service';
import { startSftpServer } from './support/sftp-server';

describe('NAS SFTP (e2e)', () => {
  const origin = 'http://localhost:3000';
  const atlasPassword = 'Atlas-test-password-2026';
  let directory: string;
  let share: string;
  let app: INestApplication;
  let nas: Awaited<ReturnType<typeof startSftpServer>>;
  let adminCookie: string;
  let viewerCookie: string;
  let connection: {
    host: string;
    port: number;
    username: string;
    rootPath: string;
    fingerprint: string;
    password: string;
  };
  const cookies = (response: { headers: Record<string, unknown> }) =>
    (response.headers['set-cookie'] as string[])
      .map((value) => value.split(';')[0])
      .join('; ');
  async function createApp() {
    const config: Record<string, unknown> = {
      ATLAS_DB_PATH: join(directory, 'db', 'atlas.sqlite'),
      ATLAS_SETUP_TOKEN: 'only-a-test-token',
      FRONTEND_ORIGIN: origin,
    };
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConfigService)
      .useValue({
        get: (name: string, fallback?: unknown) => config[name] ?? fallback,
      })
      .compile();
    const instance = module.createNestApplication();
    instance.setGlobalPrefix('api');
    instance.useLogger(false);
    await instance.init();
    return instance;
  }
  beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), 'atlas-sftp-test-'));
    share = join(directory, 'share');
    mkdirSync(share);
    mkdirSync(join(share, 'documents'));
    writeFileSync(join(share, 'bonjour.txt'), 'Bonjour depuis le NAS\n');
    writeFileSync(
      join(share, 'documents', 'photo.bin'),
      Buffer.from([0, 1, 2, 255]),
    );
    writeFileSync(join(directory, 'outside.txt'), 'Ne pas exposer');
    symlinkSync(join(directory, 'outside.txt'), join(share, 'outside-link'));
    symlinkSync(directory, join(share, 'outside-directory'));
    nas = await startSftpServer(directory);
    connection = {
      host: nas.host,
      port: nas.port,
      username: nas.username,
      password: nas.password,
      fingerprint: nas.fingerprint,
      rootPath: share,
    };
    app = await createApp();
    const response = await request(app.getHttpServer())
      .post('/api/auth/setup')
      .set('Origin', origin)
      .send({
        name: 'Admin NAS',
        username: 'admin',
        password: atlasPassword,
        token: 'only-a-test-token',
      })
      .expect(201);
    adminCookie = cookies(response);
    await request(app.getHttpServer())
      .post('/api/users')
      .set('Origin', origin)
      .set('Cookie', adminCookie)
      .send({
        name: 'Lecteur NAS',
        username: 'viewer',
        role: 'viewer',
        active: true,
        permissions: [],
        password: atlasPassword,
      })
      .expect(201);
    viewerCookie = cookies(
      await request(app.getHttpServer())
        .post('/api/auth/login')
        .set('Origin', origin)
        .send({ username: 'viewer', password: atlasPassword })
        .expect(200),
    );
  }, 20000);
  afterAll(async () => {
    await app?.close();
    await nas?.close();
    if (directory) rmSync(directory, { recursive: true, force: true });
  });

  it('protège les réglages NAS et distingue lecture et écriture', async () => {
    await request(app.getHttpServer()).get('/api/nas/config').expect(401);
    await request(app.getHttpServer())
      .get('/api/nas/config')
      .set('Cookie', viewerCookie)
      .expect(403);
    await request(app.getHttpServer())
      .post('/api/nas/fingerprint')
      .set('Cookie', viewerCookie)
      .set('Origin', origin)
      .send({ host: nas.host, port: nas.port })
      .expect(403);
    await request(app.getHttpServer())
      .post('/api/nas/folders')
      .set('Cookie', viewerCookie)
      .set('Origin', origin)
      .send({ path: '/', name: 'refusé' })
      .expect(403);
    await request(app.getHttpServer())
      .patch('/api/nas/config')
      .set('Cookie', adminCookie)
      .set('Origin', 'https://other.example')
      .send(connection)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/nas/status')
      .set('Cookie', viewerCookie)
      .expect(200)
      .expect({ configured: false, protocol: 'sftp' });
  });
  it('récupère l’empreinte sans envoyer de mot de passe', async () => {
    const count = nas.authentications.length;
    await request(app.getHttpServer())
      .post('/api/nas/fingerprint')
      .set('Cookie', adminCookie)
      .set('Origin', origin)
      .send({ host: nas.host, port: nas.port })
      .expect(200)
      .expect({ fingerprint: nas.fingerprint });
    expect(nas.authentications).toHaveLength(count);
  });
  it('rejette une clé différente avant l’authentification et signale les mauvais identifiants', async () => {
    const count = nas.authentications.length;
    await request(app.getHttpServer())
      .post('/api/nas/test')
      .set('Cookie', adminCookie)
      .set('Origin', origin)
      .send({ ...connection, fingerprint: 'SHA256:' + 'A'.repeat(43) })
      .expect(502);
    expect(nas.authentications).toHaveLength(count);
    const rejected = await request(app.getHttpServer())
      .post('/api/nas/test')
      .set('Cookie', adminCookie)
      .set('Origin', origin)
      .send({ ...connection, password: 'wrong-password' })
      .expect(502);
    expect(rejected.body.message).toMatch(/refusé/);
    await request(app.getHttpServer())
      .post('/api/nas/test')
      .set('Cookie', adminCookie)
      .set('Origin', origin)
      .send(connection)
      .expect(200);
  });
  it('enregistre une configuration validée avec un mot de passe chiffré', async () => {
    for (const invalid of [
      { host: 'sftp://nas.local' },
      { port: 0 },
      { rootPath: 'relative' },
      { fingerprint: '' },
    ])
      await request(app.getHttpServer())
        .patch('/api/nas/config')
        .set('Cookie', adminCookie)
        .set('Origin', origin)
        .send({ ...connection, ...invalid })
        .expect(400);
    const response = await request(app.getHttpServer())
      .patch('/api/nas/config')
      .set('Cookie', adminCookie)
      .set('Origin', origin)
      .send(connection)
      .expect(200);
    expect(response.body.passwordSaved).toBe(true);
    expect(response.body.password).toBeUndefined();
    expect(response.text).not.toContain(nas.password);
    const row = app
      .get(DatabaseService)
      .db.prepare('SELECT * FROM nas_settings WHERE id=1')
      .get()!;
    expect(String(row.config_json)).not.toContain(nas.password);
    expect(String(row.password_cipher)).not.toContain(nas.password);
    expect(statSync(join(directory, 'db', 'nas-secret.key')).mode & 0o777).toBe(
      0o600,
    );
    expect(readFileSync(join(directory, 'db', 'nas-secret.key')).length).toBe(
      32,
    );
    await request(app.getHttpServer())
      .get('/api/nas/config')
      .set('Cookie', adminCookie)
      .expect(200)
      .expect(response.body);
  });
  it('parcourt les dossiers et télécharge les fichiers du vrai serveur SFTP', async () => {
    const result = await request(app.getHttpServer())
      .get('/api/nas/files')
      .set('Cookie', viewerCookie)
      .expect(200);
    expect(result.body.path).toBe('/');
    expect(result.body.files).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'bonjour.txt',
          type: 'file',
          size: 22,
        }),
        expect.objectContaining({ name: 'documents', type: 'directory' }),
      ]),
    );
    const nested = await request(app.getHttpServer())
      .get('/api/nas/files')
      .query({ path: '/documents' })
      .set('Cookie', viewerCookie)
      .expect(200);
    expect(nested.body.files[0].name).toBe('photo.bin');
    const file = await request(app.getHttpServer())
      .get('/api/nas/download')
      .query({ path: '/documents/photo.bin' })
      .set('Cookie', viewerCookie)
      .expect(200);
    expect(file.body).toEqual(Buffer.from([0, 1, 2, 255]));
    expect(file.headers['content-disposition']).toContain('attachment;');
    expect(file.headers['content-type']).toBe('application/octet-stream');
  });
  it('bloque les traversées de chemin et les liens sortant du partage', async () => {
    for (const path of [
      '../outside.txt',
      '/documents/../../outside.txt',
      '/foo\\bar',
    ])
      await request(app.getHttpServer())
        .get('/api/nas/files')
        .query({ path })
        .set('Cookie', adminCookie)
        .expect(400);
    await request(app.getHttpServer())
      .get('/api/nas/download')
      .query({ path: '/outside-link' })
      .set('Cookie', adminCookie)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/nas/files')
      .query({ path: '/outside-directory' })
      .set('Cookie', adminCookie)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/nas/files')
      .query({ path: '/missing' })
      .set('Cookie', adminCookie)
      .expect(404);
    await request(app.getHttpServer())
      .post('/api/nas/folders')
      .set('Origin', origin)
      .set('Cookie', adminCookie)
      .send({ path: '/', name: '../outside' })
      .expect(400);
  });
  it('crée un dossier et envoie un fichier sans écraser un fichier existant', async () => {
    await request(app.getHttpServer())
      .post('/api/nas/folders')
      .set('Origin', origin)
      .set('Cookie', adminCookie)
      .send({ path: '/', name: 'envois' })
      .expect(201);
    const content = Buffer.alloc(96 * 1024, 137);
    await request(app.getHttpServer())
      .post('/api/nas/files')
      .query({ path: '/envois', name: 'upload.bin' })
      .set('Origin', origin)
      .set('Cookie', adminCookie)
      .set('Content-Type', 'application/octet-stream')
      .send(content)
      .expect(201)
      .expect({ name: 'upload.bin', bytes: content.length });
    expect(readFileSync(join(share, 'envois', 'upload.bin'))).toEqual(content);
    await request(app.getHttpServer())
      .post('/api/nas/files')
      .query({ path: '/envois', name: 'upload.bin' })
      .set('Origin', origin)
      .set('Cookie', adminCookie)
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from('overwrite'))
      .expect(409);
    expect(readFileSync(join(share, 'envois', 'upload.bin'))).toEqual(content);
    await request(app.getHttpServer())
      .post('/api/nas/files')
      .query({ path: '/', name: '../invalid.bin' })
      .set('Origin', origin)
      .set('Cookie', adminCookie)
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from('bad'))
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/nas/files')
      .query({ path: '/', name: 'large.bin' })
      .set('Origin', origin)
      .set('Cookie', adminCookie)
      .set('Content-Type', 'application/octet-stream')
      .set('Content-Length', String(MAX_NAS_UPLOAD + 1))
      .send(Buffer.from('x'))
      .expect(413);
    expect(existsSync(join(share, 'large.bin'))).toBe(false);
  });
  it('garde le secret quand le formulaire est vide mais pas pour un autre identifiant', async () => {
    const { password: _password, ...withoutPassword } = connection;
    await request(app.getHttpServer())
      .patch('/api/nas/config')
      .set('Origin', origin)
      .set('Cookie', adminCookie)
      .send(withoutPassword)
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/nas/test')
      .set('Origin', origin)
      .set('Cookie', adminCookie)
      .send(withoutPassword)
      .expect(200);
    await request(app.getHttpServer())
      .patch('/api/nas/config')
      .set('Origin', origin)
      .set('Cookie', adminCookie)
      .send({ ...withoutPassword, username: 'different' })
      .expect(400);
  });
  it('retrouve la configuration et déchiffre le mot de passe après un redémarrage', async () => {
    await app.close();
    app = await createApp();
    await request(app.getHttpServer())
      .get('/api/nas/files')
      .set('Cookie', adminCookie)
      .expect(200);
    const response = await request(app.getHttpServer())
      .get('/api/nas/config')
      .set('Cookie', adminCookie)
      .expect(200);
    expect(response.body.configured).toBe(true);
    expect(response.body.password).toBeUndefined();
  });
  it('retire la configuration sans supprimer les fichiers du NAS', async () => {
    await request(app.getHttpServer())
      .delete('/api/nas/config')
      .set('Origin', origin)
      .set('Cookie', adminCookie)
      .expect(204);
    await request(app.getHttpServer())
      .get('/api/nas/status')
      .set('Cookie', viewerCookie)
      .expect(200)
      .expect({ configured: false, protocol: 'sftp' });
    expect(existsSync(join(share, 'envois', 'upload.bin'))).toBe(true);
  });
});
