import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  BadRequestException,
  HttpCode,
  ConflictException,
} from '@nestjs/common';
import { DatabaseService } from '../access/database.service';
@Controller('cameras')
export class CamerasController {
  constructor(private readonly database: DatabaseService) {
    database.db.exec(
      'CREATE TABLE IF NOT EXISTS cameras(name TEXT PRIMARY KEY, label TEXT NOT NULL, url TEXT NOT NULL)',
    );
  }
  @Get() list() {
    return this.database.db
      .prepare('SELECT name,label,url FROM cameras ORDER BY rowid')
      .all();
  }
  @Post() add(@Body() value: unknown) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new BadRequestException('Caméra invalide.');
    const camera = value as Record<string, unknown>;
    if (
      Object.keys(camera).some(
        (key) => !['name', 'label', 'url'].includes(key),
      ) ||
      typeof camera.name !== 'string' ||
      !camera.name ||
      camera.name.length > 100 ||
      typeof camera.label !== 'string' ||
      !camera.label.trim() ||
      camera.label.length > 100 ||
      typeof camera.url !== 'string' ||
      camera.url.length > 4096
    )
      throw new BadRequestException('Caméra invalide.');
    let url: URL;
    try {
      url = new URL(camera.url);
    } catch {
      throw new BadRequestException('Adresse du flux invalide.');
    }
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password
    )
      throw new BadRequestException(
        'Le flux doit être HTTP(S), sans identifiants dans son URL.',
      );
    if (
      this.database.db
        .prepare('SELECT name FROM cameras WHERE name=?')
        .get(camera.name)
    )
      throw new ConflictException('Cette caméra existe déjà.');
    this.database.db
      .prepare('INSERT INTO cameras VALUES(?,?,?)')
      .run(camera.name, camera.label.trim(), url.href);
    return { name: camera.name, label: camera.label.trim(), url: url.href };
  }
  @Delete(':name') @HttpCode(204) remove(@Param('name') name: string) {
    this.database.db.prepare('DELETE FROM cameras WHERE name=?').run(name);
  }
}
