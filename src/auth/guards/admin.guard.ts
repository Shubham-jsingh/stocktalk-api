import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type { AuthUser } from '../interfaces/auth-user';

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthUser }>();
    const auth = request.user;
    if (!auth) {
      throw new ForbiddenException('Admin access required');
    }
    if (this.isAdmin(auth)) {
      return true;
    }
    throw new ForbiddenException('Admin access required');
  }

  private isAdmin(auth: AuthUser): boolean {
    if (auth.roles.some((role) => role.toLowerCase() === 'admin')) {
      return true;
    }
    const extra = this.config.get<string>('ADMIN_USER_IDS') ?? '';
    const ids = extra
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);
    return ids.includes(auth.uid);
  }
}
