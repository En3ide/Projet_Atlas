import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Req,
  Res,
  BadRequestException,
} from '@nestjs/common';
import type { Response } from 'express';
import type { AuthRequest } from './access.types';
import { AccessService } from './access.service';
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new BadRequestException('Corps JSON invalide.');
  return value as Record<string, unknown>;
}
@Controller('auth')
export class AuthController {
  constructor(private readonly access: AccessService) {}
  private cookie(response: Response, token: string) {
    response.cookie('atlas_session', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/api',
      maxAge: 8 * 3600_000,
    });
  }
  @Get('status') status() {
    return { setupRequired: this.access.setupRequired() };
  }
  @Post('setup') async setup(
    @Body() value: unknown,
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    this.access.limit(request.ip ?? 'unknown');
    const user = await this.access.setup(record(value));
    this.cookie(response, this.access.createSession(user));
    return user;
  }
  @Post('login') @HttpCode(200) async login(
    @Body() value: unknown,
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    this.access.limit(request.ip ?? 'unknown');
    const body = record(value);
    const user = await this.access.login(body.username, body.password);
    this.cookie(response, this.access.createSession(user));
    return user;
  }
  @Get('me') me(@Req() request: AuthRequest) {
    return request.user;
  }
  @Post('logout') @HttpCode(204) logout(
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    this.access.logout(request.headers.cookie);
    response.clearCookie('atlas_session', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/api',
    });
  }
  @Post('password') @HttpCode(200) async password(
    @Body() value: unknown,
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const body = record(value);
    await this.access.changePassword(
      request.user,
      body.currentPassword,
      body.password,
    );
    this.cookie(
      response,
      this.access.createSession(
        await this.access.login(request.user.username, body.password),
      ),
    );
    return { success: true };
  }
}
@Controller('users')
export class UsersController {
  constructor(private readonly access: AccessService) {}
  @Get() list() {
    return this.access.list();
  }
  @Post() create(@Body() value: unknown) {
    return this.access.create(record(value));
  }
  @Patch(':id') async update(
    @Param('id') id: string,
    @Body() value: unknown,
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const user = await this.access.update(id, record(value), request.user);
    if (id === request.user.id)
      response.cookie('atlas_session', this.access.createSession(user), {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/api',
        maxAge: 8 * 3600_000,
      });
    return user;
  }
  @Delete(':id') @HttpCode(204) remove(
    @Param('id') id: string,
    @Req() request: AuthRequest,
  ) {
    this.access.remove(id, request.user);
  }
}
