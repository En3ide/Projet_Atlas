import {
  BadRequestException,
  UnauthorizedException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { DatabaseService } from '../access/database.service';
import { AccessService } from '../access/access.service';
import type { User } from '../access/access.types';
import fields from './fields.json';
export const globalKeys = ['instanceName', 'scanTimeout', 'idleMinutes'];
@Injectable()
export class PreferencesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly access: AccessService,
  ) {}
  defaults(): Record<string, string | number | boolean> {
    return Object.fromEntries(
      fields.map((field) => [field.key, field.default]),
    );
  }
  globalValues(): Record<string, string | number | boolean> {
    const row = this.database.db
      .prepare('SELECT values_json FROM app_settings WHERE id=1')
      .get()!;
    return { ...this.defaults(), ...JSON.parse(String(row.values_json)) };
  }
  get(user: User) {
    const row = this.database.db
      .prepare('SELECT preferences FROM users WHERE id=?')
      .get(user.id);
    if (!row) throw new UnauthorizedException('Ce compte n’existe plus.');
    return {
      values: {
        ...this.defaults(),
        ...JSON.parse(String(row.preferences)),
        ...Object.fromEntries(
          globalKeys.map((key) => [key, this.globalValues()[key]]),
        ),
      },
      globalKeys,
    };
  }
  update(user: User, body: unknown) {
    if (!body || typeof body !== 'object' || Array.isArray(body))
      throw new BadRequestException('Préférences invalides.');
    const values = body as Record<string, unknown>;
    for (const [key, value] of Object.entries(values)) {
      const field = fields.find((item) => item.key === key);
      if (!field || typeof value !== typeof field.default)
        throw new BadRequestException('Réglage inconnu ou invalide : ' + key);
      if (
        typeof value === 'number' &&
        (!Number.isInteger(value) ||
          value < (field.min ?? -Infinity) ||
          value > (field.max ?? Infinity))
      )
        throw new BadRequestException('Valeur hors limites : ' + key);
      if (
        typeof value === 'string' &&
        (value.length > 100 ||
          (field.options &&
            !field.options.some((option) => option.value === value)) ||
          (field.type === 'color' && !/^#[0-9a-f]{6}$/i.test(value)))
      )
        throw new BadRequestException('Valeur invalide : ' + key);
      if (
        globalKeys.includes(key) &&
        !this.access.hasPermission(user, 'settings.manage')
      )
        throw new ForbiddenException(
          'Ce réglage nécessite les droits d’administration du serveur.',
        );
    }
    if (
      values.instanceName !== undefined &&
      !(values.instanceName as string).trim()
    )
      throw new BadRequestException(
        'Le nom de l’instance ne peut pas être vide.',
      );
    if (
      values.defaultInterface !== undefined &&
      (values.defaultInterface as string).length > 15
    )
      throw new BadRequestException('Interface trop longue.');
    if (
      values.defaultCidr &&
      !/^(?:(?:25[0-5]|2[0-4]\d|1\d{2}|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d{2}|[1-9]?\d)\/(?:2\d|3[0-2])$/.test(
        values.defaultCidr as string,
      )
    )
      throw new BadRequestException('Plage IPv4 invalide.');
    this.database.transaction(() => {
      const row = this.database.db
        .prepare('SELECT preferences FROM users WHERE id=?')
        .get(user.id);
      if (!row) throw new UnauthorizedException('Ce compte n’existe plus.');
      const personal = JSON.parse(String(row.preferences));
      const global = this.globalValues();
      for (const [key, value] of Object.entries(values)) {
        if (globalKeys.includes(key))
          global[key] = value as string | number | boolean;
        else personal[key] = value;
      }
      this.database.db
        .prepare('UPDATE users SET preferences=? WHERE id=?')
        .run(JSON.stringify(personal), user.id);
      this.database.db
        .prepare('UPDATE app_settings SET values_json=? WHERE id=1')
        .run(
          JSON.stringify(
            Object.fromEntries(globalKeys.map((key) => [key, global[key]])),
          ),
        );
    });
    return this.get(user);
  }
}
