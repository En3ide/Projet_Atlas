import { AccessService } from '../access/access.service';
import type { User } from '../access/access.types';
import { PreferencesService } from '../preferences/preferences.service';
import {
  Injectable,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpAdapterHost } from '@nestjs/core';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { Client } from 'ssh2';
import type { ClientChannel } from 'ssh2';
import { WebSocket, WebSocketServer } from 'ws';
import type { RawData } from 'ws';

type ConnectMessage = {
  type: 'connect';
  username: string;
  password: string;
  cols: number;
  rows: number;
};

type TerminalMessage =
  | ConnectMessage
  | { type: 'input'; data: string }
  | { type: 'resize'; cols: number; rows: number };

function dimensionsValid(value: Record<string, unknown>): boolean {
  return (
    Number.isInteger(value.cols) &&
    Number.isInteger(value.rows) &&
    Number(value.cols) >= 2 &&
    Number(value.cols) <= 500 &&
    Number(value.rows) >= 2 &&
    Number(value.rows) <= 200
  );
}

// On refuse les messages qui ne correspondent pas au protocole du terminal
function parseMessage(data: RawData): TerminalMessage | null {
  let value: unknown;
  try {
    const buffer = Array.isArray(data)
      ? Buffer.concat(data)
      : Buffer.isBuffer(data)
        ? data
        : Buffer.from(data);
    value = JSON.parse(buffer.toString('utf8'));
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const message = value as Record<string, unknown>;
  const keys = Object.keys(message);
  if (
    message.type === 'connect' &&
    keys.every((key) =>
      ['type', 'username', 'password', 'cols', 'rows'].includes(key),
    ) &&
    typeof message.username === 'string' &&
    message.username.length > 0 &&
    message.username.length <= 128 &&
    !Array.from(message.username).some(
      (character) =>
        character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    ) &&
    typeof message.password === 'string' &&
    message.password.length > 0 &&
    message.password.length <= 1024 &&
    dimensionsValid(message)
  ) {
    return message as ConnectMessage;
  }
  if (
    message.type === 'input' &&
    keys.every((key) => ['type', 'data'].includes(key)) &&
    typeof message.data === 'string' &&
    Buffer.byteLength(message.data) <= 8192
  ) {
    return { type: 'input', data: message.data };
  }
  if (
    message.type === 'resize' &&
    keys.every((key) => ['type', 'cols', 'rows'].includes(key)) &&
    dimensionsValid(message)
  ) {
    return {
      type: 'resize',
      cols: Number(message.cols),
      rows: Number(message.rows),
    };
  }
  return null;
}

@Injectable()
export class TerminalGateway
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private server?: Server;
  private readonly webSockets = new WebSocketServer({
    noServer: true,
    maxPayload: 64 * 1024,
  });
  private readonly sessions = new Set<() => void>();
  private readonly attempts = new Map<
    string,
    { count: number; expires: number }
  >();
  private disposed = false;

  constructor(
    private readonly adapterHost: HttpAdapterHost,
    private readonly config: ConfigService,
    private readonly access: AccessService,
    private readonly preferences: PreferencesService,
  ) {}

  /**
   * Cette fonction branche le terminal sur le même serveur HTTP que l'API
   */
  onApplicationBootstrap() {
    this.server = this.adapterHost.httpAdapter.getHttpServer() as Server;
    this.server.on('upgrade', this.upgrade);
  }

  private readonly upgrade = (
    request: IncomingMessage,
    socket: Duplex,
    head: Buffer,
  ) => {
    socket.on('error', () => socket.destroy());
    const reject = (status: string) => {
      socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`, () =>
        socket.destroy(),
      );
    };
    const path = request.url?.split('?')[0];
    if (path !== '/api/terminal') {
      reject('404 Not Found');
      return;
    }
    const origin =
      this.config.get<string>('FRONTEND_ORIGIN') ?? 'http://localhost:3000';
    if (this.disposed || request.headers.origin !== origin) {
      reject('403 Forbidden');
      return;
    }
    let user: User;
    try {
      user = this.access.authenticate(request.headers.cookie);
    } catch {
      reject('401 Unauthorized');
      return;
    }
    if (!this.access.hasPermission(user, 'terminal.connect')) {
      reject('403 Forbidden');
      return;
    }
    const now = Date.now();
    for (const [address, attempt] of this.attempts) {
      if (attempt.expires <= now) this.attempts.delete(address);
    }
    const address = request.socket.remoteAddress ?? 'unknown';
    const attempt = this.attempts.get(address) ?? {
      count: 0,
      expires: now + 60_000,
    };
    if (
      this.webSockets.clients.size >= 10 ||
      attempt.count >= 10 ||
      this.attempts.size >= 1024
    ) {
      reject('429 Too Many Requests');
      return;
    }
    attempt.count += 1;
    this.attempts.set(address, attempt);
    this.webSockets.handleUpgrade(request, socket, head, (client) =>
      this.openSession(client, user, request.headers.cookie ?? ''),
    );
  };

  /**
   * Cette fonction relie une connexion WebSocket à une session SSH indépendante
   *
   * @param socket La connexion ouverte par le navigateur
   */
  private openSession(socket: WebSocket, user: User, cookie: string) {
    const ssh = new Client();
    let stream: ClientChannel | undefined;
    let state: 'waiting' | 'connecting' | 'connected' | 'closed' = 'waiting';
    let alive = true;
    let hostRejected = false;
    let lastInput = Date.now();
    let connectionDeadline: NodeJS.Timeout | undefined;

    const send = (message: object): boolean => {
      if (socket.readyState !== WebSocket.OPEN) return false;
      if (socket.bufferedAmount > 1024 * 1024) {
        close(1009);
        return false;
      }
      socket.send(JSON.stringify(message), (error) => {
        if (error) close(1011);
      });
      return true;
    };
    const clean = () => {
      if (state === 'closed') return;
      state = 'closed';
      clearTimeout(authenticationDeadline);
      clearTimeout(connectionDeadline);
      clearInterval(heartbeat);
      stream?.destroy();
      ssh.destroy();
      this.sessions.delete(clean);
      this.access.events.off('revoked', revoked);
    };
    const close = (code = 1000) => {
      clean();
      if (socket.readyState === WebSocket.OPEN) socket.close(code);
      // On coupe aussi les clients qui ne répondent pas à la fermeture WebSocket
      const timer = setTimeout(() => socket.terminate(), 1000);
      timer.unref();
    };
    const fail = (message: string, code = 1008) => {
      send({ type: 'error', message });
      close(code);
    };
    const revoked = (id: string) => {
      if (id === user.id) close(1008);
    };
    this.access.events.on('revoked', revoked);
    const authenticationDeadline = setTimeout(() => {
      fail('Le délai de connexion au terminal est dépassé.');
    }, 15_000);
    authenticationDeadline.unref();
    const heartbeat = setInterval(() => {
      try {
        const currentUser = this.access.authenticate(cookie);
        if (!this.access.hasPermission(currentUser, 'terminal.connect')) {
          fail('Accès au terminal révoqué.');
          return;
        }
      } catch {
        fail('La session Atlas a expiré.');
        return;
      }
      if (
        Date.now() - lastInput >=
        Number(this.preferences.globalValues().idleMinutes) * 60_000
      ) {
        fail('Session fermée après une période d’inactivité.');
        return;
      }
      if (!alive) {
        clean();
        socket.terminate();
        return;
      }
      alive = false;
      if (socket.readyState === WebSocket.OPEN) socket.ping();
    }, 15_000);
    heartbeat.unref();
    this.sessions.add(clean);

    socket.on('pong', () => {
      alive = true;
    });
    socket.on('error', clean);
    socket.on('close', clean);
    ssh.on('error', (error) => {
      if (state === 'closed') return;
      const message = hostRejected
        ? "La clé du serveur SSH ne correspond pas à l'empreinte configurée."
        : error.level === 'client-authentication'
          ? 'Identifiants SSH refusés.'
          : 'Connexion SSH impossible.';
      fail(message, 1011);
    });
    ssh.on('close', () => {
      if (state === 'closed') return;
      send({ type: 'status', status: 'disconnected' });
      close();
    });

    socket.on('message', (data, binary) => {
      if (state === 'closed') return;
      const message = binary ? null : parseMessage(data);
      if (!message) {
        fail('Le message envoyé au terminal est invalide.');
        return;
      }
      if (message.type === 'connect') {
        if (state !== 'waiting') {
          fail('Une connexion SSH est déjà en cours.');
          return;
        }
        const host = this.config.get<string>('SSH_HOST')?.trim();
        const port = Number(this.config.get<string>('SSH_PORT') ?? '22');
        const fingerprint = this.config
          .get<string>('SSH_HOST_FINGERPRINT')
          ?.trim();
        if (
          !host ||
          !Number.isInteger(port) ||
          port < 1 ||
          port > 65535 ||
          !fingerprint ||
          !/^SHA256:[A-Za-z0-9+/]{43}=?$/.test(fingerprint)
        ) {
          fail("Le serveur SSH n'est pas configuré dans le backend.", 1011);
          return;
        }
        const expectedKey = Buffer.from(fingerprint.slice(7), 'base64');
        state = 'connecting';
        clearTimeout(authenticationDeadline);
        connectionDeadline = setTimeout(() => {
          fail('Le délai de connexion au serveur SSH est dépassé.', 1011);
        }, 15_000);
        connectionDeadline.unref();
        send({ type: 'status', status: 'connecting' });
        ssh.once('ready', () => {
          if (state === 'closed') return;
          ssh.shell(
            { term: 'xterm-256color', cols: message.cols, rows: message.rows },
            (error, channel) => {
              if (state === 'closed') {
                channel?.destroy();
                return;
              }
              if (error) {
                fail("Impossible d'ouvrir le terminal SSH.", 1011);
                return;
              }
              stream = channel;
              state = 'connected';
              clearTimeout(connectionDeadline);
              channel.setEncoding('utf8');
              channel.stderr.setEncoding('utf8');
              channel.on('data', (output: string) =>
                send({ type: 'data', data: output }),
              );
              channel.stderr.on('data', (output: string) =>
                send({ type: 'data', data: output }),
              );
              channel.on('error', () =>
                fail('Le terminal SSH a rencontré une erreur.', 1011),
              );
              channel.on('close', () => {
                if (state === 'closed') return;
                send({ type: 'status', status: 'disconnected' });
                close();
              });
              send({ type: 'status', status: 'connected' });
            },
          );
        });
        try {
          ssh.connect({
            host,
            port,
            username: message.username,
            password: message.password,
            readyTimeout: 10_000,
            keepaliveInterval: 15_000,
            keepaliveCountMax: 3,
            tryKeyboard: false,
            hostVerifier: (key: Buffer) => {
              const actualKey = createHash('sha256').update(key).digest();
              const verified =
                expectedKey.length === actualKey.length &&
                timingSafeEqual(expectedKey, actualKey);
              hostRejected = !verified;
              return verified;
            },
          });
        } catch {
          fail('Connexion SSH impossible.', 1011);
        }
        return;
      }
      if (state !== 'connected' || !stream) {
        fail(
          'La connexion SSH doit être établie avant de saisir une commande.',
        );
        return;
      }
      if (message.type === 'input') {
        lastInput = Date.now();
        if (stream.writableLength > 256 * 1024) {
          fail('Trop de données sont en attente dans le terminal.');
          return;
        }
        stream.write(message.data);
      } else {
        stream.setWindow(message.rows, message.cols, 0, 0);
      }
    });
  }

  onModuleDestroy() {
    this.disposed = true;
    this.server?.off('upgrade', this.upgrade);
    for (const clean of this.sessions) clean();
    for (const socket of this.webSockets.clients) socket.terminate();
    this.webSockets.close();
    this.attempts.clear();
  }
}
