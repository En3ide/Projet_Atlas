import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Patch,
  Post,
  Query,
  Req,
  Res,
  HttpCode,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { NasConfigService } from './nas-config.service';
import { NasService } from './nas.service';

@Controller('nas')
export class NasController {
  constructor(
    private readonly config: NasConfigService,
    private readonly nas: NasService,
  ) {}
  @Get('config') @Header('Cache-Control', 'no-store') getConfig() {
    return this.config.get();
  }
  @Patch('config') saveConfig(@Body() body: unknown) {
    return this.config.save(body);
  }
  @Delete('config') @HttpCode(204) clearConfig() {
    this.config.clear();
  }
  @Post('fingerprint') @HttpCode(200) fingerprint(@Body() body: unknown) {
    return this.nas.fingerprint(body);
  }
  @Post('test') @HttpCode(200) test(@Body() body: unknown) {
    return this.nas.test(body);
  }
  @Get('status') @Header('Cache-Control', 'no-store') status() {
    return { configured: this.config.get().configured, protocol: 'sftp' };
  }
  @Get('files') @Header('Cache-Control', 'no-store') list(
    @Query('path') path?: string,
  ) {
    return this.nas.list(path);
  }
  @Get('download') @Header('Cache-Control', 'no-store') async download(
    @Query('path') path: string,
    @Res() response: Response,
  ) {
    try {
      await this.nas.download(path, response);
    } catch (error) {
      if (response.headersSent || response.destroyed) response.destroy();
      else throw error;
    }
  }
  @Post('files') upload(
    @Query('path') path: string,
    @Query('name') name: string,
    @Req() request: Request,
  ) {
    return this.nas.upload(path, name, request);
  }
  @Post('folders') mkdir(@Body() body: { path?: unknown; name?: unknown }) {
    return this.nas.mkdir(body?.path, body?.name);
  }
}
