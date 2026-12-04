import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/access/database.service';

const origin = 'http://localhost:3000';
const password = 'Atlas-test-password-2026';
describe('Comptes et préférences SQLite', () => {
  let app: INestApplication;
  let adminCookie: string;
  let viewerCookie: string;
  let viewerId: string;
  let adminId: string;
  const account = {
    name: 'Lecteur',
    username: 'viewer',
    role: 'viewer',
    active: true,
    permissions: [],
    password,
  };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.useLogger(false);
    await app.init();
  });
  afterAll(async () => {
    await app?.close();
  });
  const cookie = (response: { headers: Record<string, unknown> }) =>
    (response.headers['set-cookie'] as string[])
      .map((value) => value.split(';')[0])
      .join('; ');
  it('refuse l’accès anonyme et une origine étrangère', async () => {
    await request(app.getHttpServer()).get('/api/settings').expect(401);
    await request(app.getHttpServer())
      .post('/api/auth/setup')
      .set('Origin', 'https://foreign.example')
      .send({})
      .expect(403);
    await request(app.getHttpServer())
      .post('/api/auth/setup')
      .set('Origin', origin)
      .send({ token: 'wrong' })
      .expect(403);
  });
  it('crée le premier administrateur uniquement avec la clé d’initialisation', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/setup')
      .set('Origin', origin)
      .send({
        name: 'Administrateur',
        username: 'admin',
        password,
        token: process.env.ATLAS_SETUP_TOKEN,
      })
      .expect(201);
    adminCookie = cookie(response);
    adminId = response.body.id;
    expect(response.headers['set-cookie'].join(';')).toContain('HttpOnly');
    expect(response.body.password_hash).toBeUndefined();
    await request(app.getHttpServer())
      .get('/api/auth/status')
      .expect(200)
      .expect({ setupRequired: false });
    await request(app.getHttpServer())
      .post('/api/auth/setup')
      .set('Origin', origin)
      .send({ token: process.env.ATLAS_SETUP_TOKEN })
      .expect(403);
  });
  it('sauvegarde les réglages et rejette atomiquement les champs invalides', async () => {
    await request(app.getHttpServer())
      .patch('/api/settings')
      .set('Origin', origin)
      .set('Cookie', adminCookie)
      .send({
        accent: '#aabbcc',
        titleFont: 'georgia',
        instanceName: 'Atlas maison',
        idleMinutes: 1,
      })
      .expect(200);
    await request(app.getHttpServer())
      .patch('/api/settings')
      .set('Origin', origin)
      .set('Cookie', adminCookie)
      .send({ accent: '#ffffff', refreshSeconds: 0 })
      .expect(400);
    const response = await request(app.getHttpServer())
      .get('/api/settings')
      .set('Cookie', adminCookie)
      .expect(200);
    expect(response.body.values).toMatchObject({
      accent: '#aabbcc',
      titleFont: 'georgia',
      instanceName: 'Atlas maison',
      idleMinutes: 1,
    });
    await request(app.getHttpServer())
      .patch('/api/settings')
      .set('Origin', origin)
      .set('Cookie', adminCookie)
      .send({ accent: 'red' })
      .expect(400);
  });
  it('crée un utilisateur dont les préférences et droits restent isolés', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/users')
      .set('Cookie', adminCookie)
      .set('Origin', origin)
      .send(account)
      .expect(201);
    viewerId = response.body.id;
    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('Origin', origin)
      .send({ username: account.username, password })
      .expect(200);
    viewerCookie = cookie(login);
    const preferences = await request(app.getHttpServer())
      .get('/api/settings')
      .set('Cookie', viewerCookie)
      .expect(200);
    expect(preferences.body.values.accent).toBe('#00ff78');
    expect(preferences.body.values.instanceName).toBe('Atlas maison');
    await request(app.getHttpServer())
      .patch('/api/settings')
      .set('Cookie', viewerCookie)
      .set('Origin', origin)
      .send({ accent: '#bbccdd' })
      .expect(200);
    await request(app.getHttpServer())
      .patch('/api/settings')
      .set('Cookie', viewerCookie)
      .set('Origin', origin)
      .send({ scanTimeout: 5 })
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/users')
      .set('Cookie', viewerCookie)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/USERS')
      .set('Cookie', viewerCookie)
      .expect(403);
    await request(app.getHttpServer())
      .post('/api/network/scans')
      .set('Cookie', viewerCookie)
      .set('Origin', origin)
      .send({})
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Cookie', viewerCookie)
      .expect(200);
  });
  it('vérifie les droits caméra sur le serveur', async () => {
    const camera = {
      name: 'test-camera',
      label: 'Jardin',
      url: 'https://camera.example/live.m3u8',
    };
    await request(app.getHttpServer())
      .post('/api/cameras')
      .set('Cookie', viewerCookie)
      .set('Origin', origin)
      .send(camera)
      .expect(403);
    await request(app.getHttpServer())
      .post('/api/cameras')
      .set('Cookie', adminCookie)
      .set('Origin', origin)
      .send(camera)
      .expect(201);
    await request(app.getHttpServer())
      .get('/api/cameras')
      .set('Cookie', viewerCookie)
      .expect(200)
      .expect([camera]);
    await request(app.getHttpServer())
      .delete('/api/cameras/test-camera')
      .set('Cookie', adminCookie)
      .set('Origin', origin)
      .expect(204);
  });
  it('empêche la suppression ou la rétrogradation de son propre administrateur', async () => {
    await request(app.getHttpServer())
      .delete('/api/users/' + adminId)
      .set('Cookie', adminCookie)
      .set('Origin', origin)
      .expect(400);
    await request(app.getHttpServer())
      .patch('/api/users/' + adminId)
      .set('Cookie', adminCookie)
      .set('Origin', origin)
      .send({ ...account, username: 'admin', role: 'viewer' })
      .expect(400);
  });
  it('révoque les sessions quand les droits sont modifiés', async () => {
    await request(app.getHttpServer())
      .patch('/api/users/' + viewerId)
      .set('Cookie', adminCookie)
      .set('Origin', origin)
      .send({ ...account, role: 'custom', permissions: ['dashboard.read'] })
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Cookie', viewerCookie)
      .expect(401);
    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('Origin', origin)
      .send({ username: account.username, password })
      .expect(200);
    viewerCookie = cookie(login);
    await request(app.getHttpServer())
      .get('/api/cameras')
      .set('Cookie', viewerCookie)
      .expect(403);
  });
  it('change le mot de passe et ferme les anciennes sessions', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/password')
      .set('Cookie', viewerCookie)
      .set('Origin', origin)
      .send({ currentPassword: password, password: 'New-Atlas-password-2026' })
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Cookie', viewerCookie)
      .expect(401);
    viewerCookie = cookie(response);
    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Cookie', viewerCookie)
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('Origin', origin)
      .send({ username: account.username, password })
      .expect(401);
  });
  it('désactive et supprime réellement un compte', async () => {
    await request(app.getHttpServer())
      .patch('/api/users/' + viewerId)
      .set('Cookie', adminCookie)
      .set('Origin', origin)
      .send({ ...account, active: false })
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Cookie', viewerCookie)
      .expect(401);
    await request(app.getHttpServer())
      .delete('/api/users/' + viewerId)
      .set('Cookie', adminCookie)
      .set('Origin', origin)
      .expect(204);
    await request(app.getHttpServer())
      .post('/api/auth/logout')
      .set('Cookie', adminCookie)
      .set('Origin', origin)
      .expect(204);
    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Cookie', adminCookie)
      .expect(401);
  });
  it('conserve les données après fermeture et réouverture de SQLite', () => {
    const directory = mkdtempSync(join(tmpdir(), 'atlas-sqlite-'));
    const config = new ConfigService({
      ATLAS_DB_PATH: join(directory, 'test.sqlite'),
      ATLAS_SETUP_TOKEN: 'test-token',
    });
    let db: DatabaseService | undefined;
    try {
      db = new DatabaseService(config);
      db.db
        .prepare('UPDATE app_settings SET values_json=? WHERE id=1')
        .run(JSON.stringify({ instanceName: 'Persistent Atlas' }));
      db.onModuleDestroy();
      db = new DatabaseService(config);
      expect(
        JSON.parse(
          String(
            db.db
              .prepare('SELECT values_json FROM app_settings WHERE id=1')
              .get()!.values_json,
          ),
        ),
      ).toEqual({ instanceName: 'Persistent Atlas' });
    } finally {
      db?.onModuleDestroy();
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
