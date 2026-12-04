import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import {
  createHash,
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
} from 'node:crypto';
import { EventEmitter } from 'node:events';
import { DatabaseService } from './database.service';
import { permissions, rolePermissions } from './access.types';
import type { User, Role, Permission } from './access.types';
const derive = (password: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      64,
      { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    ),
  );
type Row = {
  id: string;
  name: string;
  username: string;
  role: Role;
  active: number;
  permissions: string;
  password_hash: string;
};
const digest = (value: string) =>
  createHash('sha256').update(value).digest('hex');
function passwordValid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length >= 12 &&
    Buffer.byteLength(value) <= 1024
  );
}
export function sessionToken(cookie?: string) {
  return cookie
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('atlas_session='))
    ?.slice(14);
}

@Injectable()
export class AccessService {
  readonly events = new EventEmitter();
  private readonly attempts = new Map<
    string,
    { count: number; until: number }
  >();
  private hashing = 0;
  private readonly proofs = new WeakMap<User, string>();
  constructor(readonly database: DatabaseService) {}
  private publicUser(row: Row): User {
    const user: User = {
      id: row.id,
      name: row.name,
      username: row.username,
      role: row.role,
      active: !!row.active,
      permissions:
        row.role === 'admin'
          ? [...permissions]
          : (JSON.parse(row.permissions) as Permission[]),
    };
    this.proofs.set(user, row.password_hash);
    return user;
  }
  hasPermission(user: User, permission: Permission) {
    return user.role === 'admin' || user.permissions.includes(permission);
  }
  setupRequired() {
    return !this.database.db.prepare('SELECT id FROM users LIMIT 1').get();
  }
  limit(address: string) {
    const now = Date.now();
    for (const [key, value] of this.attempts)
      if (value.until < now) this.attempts.delete(key);
    const entry = this.attempts.get(address) ?? {
      count: 0,
      until: now + 60_000,
    };
    if (entry.count >= 10 || this.attempts.size > 2000)
      throw new ForbiddenException(
        'Trop de tentatives. Réessaie dans une minute.',
      );
    entry.count++;
    this.attempts.set(address, entry);
  }
  private async hash(password: string, salt = randomBytes(16).toString('hex')) {
    if (this.hashing >= 4)
      throw new ForbiddenException('Trop de connexions simultanées.');
    this.hashing++;
    try {
      const key = await derive(password, salt);
      return salt + ':' + key.toString('hex');
    } finally {
      this.hashing--;
    }
  }
  validateProfile(body: Record<string, unknown>, creating: boolean) {
    if (
      Object.keys(body).some(
        (key) =>
          ![
            'name',
            'username',
            'role',
            'active',
            'permissions',
            'password',
          ].includes(key),
      )
    )
      throw new BadRequestException('Champ utilisateur inconnu.');
    const { name, username, role, active } = body;
    if (
      typeof name !== 'string' ||
      !name.trim() ||
      name.length > 100 ||
      typeof username !== 'string' ||
      username.length > 64 ||
      !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(username) ||
      typeof role !== 'string' ||
      !['admin', 'operator', 'viewer', 'custom'].includes(role) ||
      typeof active !== 'boolean'
    )
      throw new BadRequestException('Profil utilisateur invalide.');
    if (
      !Array.isArray(body.permissions) ||
      !body.permissions.every((value) =>
        permissions.includes(value as Permission),
      )
    )
      throw new BadRequestException('Droits invalides.');
    if (
      (creating || body.password !== undefined) &&
      !passwordValid(body.password)
    )
      throw new BadRequestException(
        'Le mot de passe doit contenir au moins 12 caractères (1024 octets maximum).',
      );
    return {
      name: name.trim(),
      username: username.trim().toLowerCase(),
      role: role as Role,
      active,
      permissions:
        role === 'custom'
          ? ([...new Set(body.permissions)] as Permission[])
          : rolePermissions(role as Role),
    };
  }
  async setup(body: Record<string, unknown>) {
    const token = typeof body.token === 'string' ? body.token : '';
    if (
      !this.setupRequired() ||
      !timingSafeEqual(
        Buffer.from(digest(token)),
        Buffer.from(digest(this.database.setupToken)),
      )
    )
      throw new ForbiddenException('Initialisation refusée.');
    const profile = this.validateProfile(
      {
        name: body.name,
        username: body.username,
        password: body.password,
        role: 'admin',
        active: true,
        permissions: [...permissions],
      },
      true,
    );
    const hash = await this.hash(body.password as string);
    return this.database.transaction(() => {
      if (!this.setupRequired())
        throw new ConflictException('Atlas possède déjà un administrateur.');
      return this.insert(profile, hash);
    });
  }
  private insert(profile: Omit<User, 'id'>, hash: string): User {
    if (
      this.database.db
        .prepare('SELECT id FROM users WHERE username=?')
        .get(profile.username)
    )
      throw new ConflictException('Cet identifiant est déjà utilisé.');
    const user = { id: randomUUID(), ...profile };
    this.database.db
      .prepare(
        'INSERT INTO users(id,name,username,password_hash,role,active,permissions) VALUES(?,?,?,?,?,?,?)',
      )
      .run(
        user.id,
        user.name,
        user.username,
        hash,
        user.role,
        user.active ? 1 : 0,
        JSON.stringify(user.permissions),
      );
    this.proofs.set(user, hash);
    return user;
  }
  async login(username: unknown, password: unknown) {
    if (
      typeof username !== 'string' ||
      typeof password !== 'string' ||
      username.length > 64 ||
      Buffer.byteLength(password) > 1024
    )
      throw new UnauthorizedException('Identifiants Atlas incorrects.');
    const row = this.database.db
      .prepare('SELECT * FROM users WHERE username=?')
      .get(username.trim().toLowerCase()) as Row | undefined;
    const stored =
      row?.password_hash ??
      '00000000000000000000000000000000:' + '0'.repeat(128);
    const [salt] = stored.split(':');
    const computed = await this.hash(password, salt);
    if (
      !row?.active ||
      !timingSafeEqual(Buffer.from(computed), Buffer.from(stored))
    )
      throw new UnauthorizedException('Identifiants Atlas incorrects.');
    const latest = this.database.db
      .prepare('SELECT * FROM users WHERE id=?')
      .get(row.id) as Row | undefined;
    if (!latest?.active || latest.password_hash !== stored)
      throw new UnauthorizedException('Identifiants Atlas incorrects.');
    return this.publicUser(latest);
  }
  createSession(user: User) {
    const current = this.database.db
      .prepare('SELECT * FROM users WHERE id=?')
      .get(user.id) as Row | undefined;
    if (
      !current?.active ||
      (this.proofs.has(user) && this.proofs.get(user) !== current.password_hash)
    )
      throw new UnauthorizedException(
        'Le compte a été modifié. Reconnecte-toi.',
      );
    const token = randomBytes(32).toString('hex');
    this.database.db
      .prepare('DELETE FROM sessions WHERE expires_at < ?')
      .run(Date.now());
    this.database.db
      .prepare('INSERT INTO sessions VALUES(?,?,?)')
      .run(digest(token), user.id, Date.now() + 8 * 3600_000);
    return token;
  }
  authenticate(cookie?: string): User {
    const token = sessionToken(cookie);
    if (!token || !/^[0-9a-f]{64}$/.test(token))
      throw new UnauthorizedException('Connecte-toi à Atlas.');
    const row = this.database.db
      .prepare(
        'SELECT u.* FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token_hash=? AND s.expires_at>? AND u.active=1',
      )
      .get(digest(token), Date.now()) as Row | undefined;
    if (!row) throw new UnauthorizedException('Session expirée ou révoquée.');
    return this.publicUser(row);
  }
  logout(cookie?: string) {
    const token = sessionToken(cookie);
    if (token) {
      const user = this.database.db
        .prepare('SELECT user_id FROM sessions WHERE token_hash=?')
        .get(digest(token));
      this.database.db
        .prepare('DELETE FROM sessions WHERE token_hash=?')
        .run(digest(token));
      if (user) this.events.emit('revoked', user.user_id);
    }
  }
  list(): User[] {
    return (
      this.database.db
        .prepare('SELECT * FROM users ORDER BY name')
        .all() as Row[]
    ).map((row) => this.publicUser(row));
  }
  async create(body: Record<string, unknown>) {
    const profile = this.validateProfile(body, true);
    const hash = await this.hash(body.password as string);
    return this.database.transaction(() => this.insert(profile, hash));
  }
  async update(id: string, body: Record<string, unknown>, actor: User) {
    const profile = this.validateProfile(body, false);
    const hash =
      body.password === undefined
        ? undefined
        : await this.hash(body.password as string);
    const user = this.database.transaction(() => {
      const previous = this.database.db
        .prepare('SELECT * FROM users WHERE id=?')
        .get(id) as Row | undefined;
      if (!previous) throw new BadRequestException('Utilisateur introuvable.');
      if (
        actor.id === id &&
        (!profile.active ||
          (previous.role === 'admin' && profile.role !== 'admin'))
      )
        throw new BadRequestException(
          'Tu ne peux pas retirer ton propre accès administrateur.',
        );
      if (
        previous.role === 'admin' &&
        previous.active &&
        (!profile.active || profile.role !== 'admin') &&
        Number(
          this.database.db
            .prepare(
              "SELECT count(*) AS count FROM users WHERE role='admin' AND active=1",
            )
            .get()!.count,
        ) <= 1
      )
        throw new BadRequestException(
          'Le dernier administrateur doit rester actif.',
        );
      if (
        this.database.db
          .prepare('SELECT id FROM users WHERE username=? AND id<>?')
          .get(profile.username, id)
      )
        throw new ConflictException('Cet identifiant est déjà utilisé.');
      this.database.db
        .prepare(
          'UPDATE users SET name=?,username=?,role=?,active=?,permissions=?,password_hash=? WHERE id=?',
        )
        .run(
          profile.name,
          profile.username,
          profile.role,
          profile.active ? 1 : 0,
          JSON.stringify(profile.permissions),
          hash ?? previous.password_hash,
          id,
        );
      this.database.db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
      return this.publicUser(
        this.database.db
          .prepare('SELECT * FROM users WHERE id=?')
          .get(id) as Row,
      );
    });
    this.events.emit('revoked', id);
    return user;
  }
  remove(id: string, actor: User) {
    if (id === actor.id)
      throw new BadRequestException(
        'Tu ne peux pas supprimer ton propre compte.',
      );
    this.database.transaction(() => {
      const user = this.database.db
        .prepare('SELECT * FROM users WHERE id=?')
        .get(id) as Row | undefined;
      if (!user) throw new BadRequestException('Utilisateur introuvable.');
      if (
        user.role === 'admin' &&
        user.active &&
        Number(
          this.database.db
            .prepare(
              "SELECT count(*) AS count FROM users WHERE role='admin' AND active=1",
            )
            .get()!.count,
        ) <= 1
      )
        throw new BadRequestException(
          'Le dernier administrateur doit rester actif.',
        );
      this.database.db.prepare('DELETE FROM users WHERE id=?').run(id);
    });
    this.events.emit('revoked', id);
  }
  async changePassword(user: User, current: unknown, next: unknown) {
    if (!passwordValid(next))
      throw new BadRequestException(
        'Le nouveau mot de passe doit contenir au moins 12 caractères.',
      );
    await this.login(user.username, current);
    const hash = await this.hash(next);
    this.database.transaction(() => {
      this.database.db
        .prepare('UPDATE users SET password_hash=? WHERE id=?')
        .run(hash, user.id);
      this.database.db
        .prepare('DELETE FROM sessions WHERE user_id=?')
        .run(user.id);
    });
    this.events.emit('revoked', user.id);
  }
}
