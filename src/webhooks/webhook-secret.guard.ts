import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';

function sha256(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

@Injectable()
export class WebhookSecretGuard implements CanActivate {
  private readonly expected: Buffer;

  constructor(config: ConfigService) {
    this.expected = sha256(config.getOrThrow<string>('WEBHOOK_SECRET'));
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const header = request.headers['x-webhook-secret'];
    const provided = typeof header === 'string' ? header : '';

    if (!timingSafeEqual(sha256(provided), this.expected)) {
      throw new UnauthorizedException('Segredo do webhook inválido');
    }
    return true;
  }
}