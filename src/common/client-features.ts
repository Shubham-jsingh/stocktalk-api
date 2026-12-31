import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

/**
 * What the calling app can show, as a comma separated list. Apps from before
 * polls don't send it.
 */
export const CLIENT_FEATURES_HEADER = 'x-nabz-features';

export function supportsPolls(request: Pick<Request, 'headers'>): boolean {
  return String(request.headers[CLIENT_FEATURES_HEADER] ?? '')
    .split(',')
    .some((feature) => feature.trim().toLowerCase() === 'polls');
}

/** Whether the calling app can show polls. Older apps must not be sent any. */
export const SupportsPolls = createParamDecorator(
  (_data: unknown, context: ExecutionContext): boolean =>
    supportsPolls(context.switchToHttp().getRequest<Request>()),
);
