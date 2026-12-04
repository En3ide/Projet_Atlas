import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AuthRequest, Permission } from './access.types';
import { AccessService } from './access.service';
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly access: AccessService,
    private readonly config: ConfigService,
  ) {}
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const path = request.path.replace(/\/+$/, '').toLowerCase();
    const method = request.method;
    if (method === 'OPTIONS') return true;
    if (method === 'GET' && ['/api/health', '/api/auth/status'].includes(path))
      return true;
    if (
      !['GET', 'HEAD'].includes(method) &&
      request.headers.origin !==
        (this.config.get<string>('FRONTEND_ORIGIN') || 'http://localhost:3000')
    )
      throw new ForbiddenException('Origine de la requête refusée.');
    if (
      method === 'POST' &&
      ['/api/auth/login', '/api/auth/setup'].includes(path)
    )
      return true;
    request.user = this.access.authenticate(request.headers.cookie);
    let permission: Permission | undefined;
    if (path.startsWith('/api/users')) permission = 'users.manage';
    else if (path.startsWith('/api/metrics')) permission = 'dashboard.read';
    else if (path.startsWith('/api/network') || path.startsWith('/api/devices'))
      permission = 'network.scan';
    else if (path.startsWith('/api/cameras'))
      permission = method === 'GET' ? 'cameras.read' : 'cameras.manage';
    else if (
      ['/api/nas/config', '/api/nas/test', '/api/nas/fingerprint'].includes(
        path,
      )
    )
      permission = 'settings.manage';
    else if (path.startsWith('/api/nas'))
      permission = ['GET', 'HEAD'].includes(method) ? 'nas.read' : 'nas.write';
    if (permission && !this.access.hasPermission(request.user, permission))
      throw new ForbiddenException(
        'Tu ne possèdes pas les droits nécessaires.',
      );
    return true;
  }
}
