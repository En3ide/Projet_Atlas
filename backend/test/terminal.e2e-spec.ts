import { AccessService } from '../src/access/access.service';
import { generateKeyPairSync, createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { Server, utils } from 'ssh2';
import { WebSocket } from 'ws';
import { AppModule } from '../src/app.module';

type Message = {
  type: string;
  status?: string;
  data?: string;
  message?: string;
};

// On ouvre un vrai serveur SSH de test, sans lancer de commandes sur la machine
describe('Terminal SSH (e2e)', () => {
  let app: INestApplication;
  const cookies = new Map<number, string>();
  let sshServer: Server;
  let url: string;
  let sshPort: number;
  let fingerprint: string;
  let lastWindow: { cols: number; rows: number } | undefined;
  const connections = new Set<{ end(): void }>();
  const sockets = new Set<WebSocket>();
  const origin = 'http://localhost:3000';
  const credentials = {
    username: 'atlas-test',
    password: 'test-password-only',
  };

  async function createApp(pin = fingerprint) {
    const settings: Record<string, unknown> = {
      ATLAS_DB_PATH: ':memory:',
      ATLAS_SETUP_TOKEN: 'test-setup-token-only',
      SSH_HOST: '127.0.0.1',
      SSH_PORT: sshPort,
      SSH_HOST_FINGERPRINT: pin,
      FRONTEND_ORIGIN: origin,
    };
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConfigService)
      .useValue({
        get: (name: string, fallback?: unknown) => settings[name] ?? fallback,
      })
      .compile();
    const instance = module.createNestApplication();
    instance.setGlobalPrefix('api');
    instance.useLogger(false);
    await instance.listen(0, '127.0.0.1');
    const access = instance.get(AccessService);
    cookies.set(
      (instance.getHttpServer().address() as AddressInfo).port,
      'atlas_session=' +
        access.createSession(
          await access.setup({
            name: 'Test admin',
            username: 'admin',
            password: 'test-password-only',
            token: 'test-setup-token-only',
          }),
        ),
    );
    return instance;
  }

  async function client(endpoint = url) {
    const socket = new WebSocket(endpoint, {
      origin,
      headers: { Cookie: cookies.get(Number(new URL(endpoint).port))! },
    });
    sockets.add(socket);
    const messages: Message[] = [];
    socket.on('message', (data) => {
      const buffer = Array.isArray(data)
        ? Buffer.concat(data)
        : Buffer.isBuffer(data)
          ? data
          : Buffer.from(data);
      messages.push(JSON.parse(buffer.toString('utf8')) as Message);
    });
    await new Promise<void>((resolve, reject) => {
      socket.once('open', resolve);
      socket.once('error', reject);
    });
    return {
      socket,
      messages,
      send: (data: unknown) => socket.send(JSON.stringify(data)),
      async wait(predicate: (message: Message) => boolean) {
        const deadline = Date.now() + 5000;
        while (Date.now() < deadline) {
          const found = messages.find(predicate);
          if (found) return found;
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        throw new Error(
          'Réponse WebSocket attendue absente : ' + JSON.stringify(messages),
        );
      },
    };
  }

  beforeAll(async () => {
    const { privateKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    });
    const parsed = utils.parseKey(privateKey);
    if (parsed instanceof Error || Array.isArray(parsed))
      throw new Error('Clé de test invalide');
    fingerprint =
      'SHA256:' +
      createHash('sha256')
        .update(parsed.getPublicSSH())
        .digest('base64')
        .replace(/=+$/, '');
    sshServer = new Server({ hostKeys: [privateKey] }, (connection) => {
      connections.add(connection);
      connection.on('close', () => connections.delete(connection));
      connection.on('error', () => {});
      connection.on('authentication', (context) => {
        if (
          context.method === 'password' &&
          context.username === credentials.username &&
          context.password === credentials.password
        ) {
          context.accept();
        } else context.reject();
      });
      connection.on('ready', () =>
        connection.on('session', (accept) => {
          const session = accept();
          session.on('pty', (acceptPty, _reject, info) => {
            lastWindow = info;
            acceptPty?.();
          });
          session.on('window-change', (acceptWindow, _reject, info) => {
            lastWindow = info;
            acceptWindow?.();
          });
          session.on('shell', (acceptShell) => {
            const stream = acceptShell();
            stream.write('server-ready\r\n');
            stream.stderr.write('stderr-ready\r\n');
            stream.on('data', (data: Buffer) => {
              if (data.toString() === 'exit\r') {
                stream.exit(0);
                stream.end();
              } else stream.write('received:' + data.toString());
            });
          });
        }),
      );
    });
    await new Promise<void>((resolve) =>
      sshServer.listen(0, '127.0.0.1', resolve),
    );
    sshPort = (sshServer.address() as AddressInfo).port;
    app = await createApp();
    url = `ws://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api/terminal`;
  }, 20000);

  afterEach(() => {
    for (const socket of sockets) socket.terminate();
    sockets.clear();
  });

  afterAll(async () => {
    await app?.close();
    for (const connection of connections) connection.end();
    if (sshServer)
      await new Promise<void>((resolve) => sshServer.close(() => resolve()));
  });

  it('authentifie en SSH, transmet les touches, stderr et le redimensionnement', async () => {
    const browser = await client();
    browser.send({ type: 'connect', ...credentials, cols: 100, rows: 30 });
    await browser.wait((message) => message.status === 'connected');
    await browser.wait(
      (message) =>
        message.type === 'data' && !!message.data?.includes('server-ready'),
    );
    await browser.wait(
      (message) =>
        message.type === 'data' && !!message.data?.includes('stderr-ready'),
    );
    browser.send({ type: 'input', data: 'printf atlas\r' });
    await browser.wait(
      (message) => message.data?.includes('received:printf atlas\r') === true,
    );
    browser.send({ type: 'resize', cols: 120, rows: 40 });
    const deadline = Date.now() + 2000;
    while (lastWindow?.cols !== 120 && Date.now() < deadline)
      await new Promise((resolve) => setTimeout(resolve, 10));
    expect(lastWindow).toMatchObject({ cols: 120, rows: 40 });
    browser.send({ type: 'input', data: 'exit\r' });
    await browser.wait((message) => message.status === 'disconnected');
  });

  it('refuse des identifiants SSH incorrects', async () => {
    const browser = await client();
    browser.send({
      type: 'connect',
      ...credentials,
      password: 'wrong-password',
      cols: 80,
      rows: 24,
    });
    await browser.wait((message) => message.type === 'error');
    expect(
      browser.messages.some((message) => message.status === 'connected'),
    ).toBe(false);
    expect(JSON.stringify(browser.messages)).not.toContain('wrong-password');
  });

  it('refuse une origine différente avant la connexion WebSocket', async () => {
    const socket = new WebSocket(url, { origin: 'https://untrusted.example' });
    sockets.add(socket);
    const failure = await new Promise<Error>((resolve) =>
      socket.once('error', resolve),
    );
    expect(failure.message).toContain('403');
  });

  it('refuse les touches avant la demande de connexion SSH', async () => {
    const browser = await client();
    browser.send({ type: 'input', data: 'id\r' });
    await browser.wait((message) => message.type === 'error');
    expect(
      browser.messages.some((message) => message.status === 'connected'),
    ).toBe(false);
  });

  it('refuse les dimensions de terminal invalides', async () => {
    const browser = await client();
    browser.send({ type: 'connect', ...credentials, cols: -1, rows: 24 });
    await browser.wait((message) => message.type === 'error');
    expect(
      browser.messages.some((message) => message.status === 'connected'),
    ).toBe(false);
  });

  it('refuse un serveur dont la clé SSH ne correspond pas à l’empreinte', async () => {
    const other = await createApp(
      'SHA256:' + Buffer.alloc(32).toString('base64').replace(/=+$/, ''),
    );
    try {
      const browser = await client(
        `ws://127.0.0.1:${(other.getHttpServer().address() as AddressInfo).port}/api/terminal`,
      );
      browser.send({ type: 'connect', ...credentials, cols: 80, rows: 24 });
      await browser.wait((message) => message.type === 'error');
      expect(
        browser.messages.some((message) => message.status === 'connected'),
      ).toBe(false);
      browser.socket.terminate();
    } finally {
      await other.close();
    }
  });
  it('refuse le WebSocket sans session Atlas', async () => {
    const socket = new WebSocket(url, { origin });
    sockets.add(socket);
    const error = await new Promise<Error>((resolve) =>
      socket.once('error', resolve),
    );
    expect(error.message).toContain('401');
  });
  it('refuse le terminal à un lecteur même avec une session valide', async () => {
    const access = app.get(AccessService);
    const user = await access.create({
      name: 'Lecteur',
      username: 'terminal-viewer',
      role: 'viewer',
      active: true,
      permissions: [],
      password: 'viewer-password-test',
    });
    const socket = new WebSocket(url, {
      origin,
      headers: { Cookie: 'atlas_session=' + access.createSession(user) },
    });
    sockets.add(socket);
    const error = await new Promise<Error>((resolve) =>
      socket.once('error', resolve),
    );
    expect(error.message).toContain('403');
  });
  it('applique le délai d’inactivité enregistré dans le backend', async () => {
    const browser = await client();
    browser.send({ type: 'connect', ...credentials, cols: 80, rows: 24 });
    await browser.wait((message) => message.status === 'connected');
    const clock = jest
      .spyOn(Date, 'now')
      .mockReturnValue(Date.now() + 16 * 60_000);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        new Promise((resolve) => browser.socket.once('close', resolve)),
        new Promise((_resolve, reject) => {
          timer = setTimeout(
            () => reject(new Error('Idle timeout not applied')),
            18000,
          );
        }),
      ]);
      expect(
        browser.messages.some(
          (message) =>
            message.type === 'error' && message.message?.includes('inactivité'),
        ),
      ).toBe(true);
    } finally {
      clock.mockRestore();
      clearTimeout(timer);
    }
  }, 20000);
  it('ferme le SSH quand la session Atlas est révoquée', async () => {
    const browser = await client();
    browser.send({ type: 'connect', ...credentials, cols: 80, rows: 24 });
    await browser.wait((message) => message.status === 'connected');
    const closed = new Promise((resolve) =>
      browser.socket.once('close', resolve),
    );
    app.get(AccessService).logout(cookies.get(Number(new URL(url).port)));
    await closed;
    expect(browser.socket.readyState).toBe(WebSocket.CLOSED);
  });
});
