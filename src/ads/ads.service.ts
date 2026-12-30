import { Injectable } from '@nestjs/common';
import { XConversionsService } from './x-conversions.service';

const DAY_MS = 24 * 60 * 60 * 1000;

// The app retries a failed report on its next launches, up to this long after the install.
export const INSTALL_MAX_AGE_MS = 7 * DAY_MS;

// The account is created by the first signed-in request, just before the app reports it.
export const SIGN_UP_MAX_AGE_MS = DAY_MS;

/** Tells ad platforms about installs and sign-ups. Nothing is stored. */
@Injectable()
export class AdsService {
  constructor(private readonly xConversions: XConversionsService) {}

  async reportInstall(advertisingId: string, installedAt: number) {
    if (Date.now() - installedAt > INSTALL_MAX_AGE_MS) {
      return;
    }
    await this.xConversions.send('INSTALL', advertisingId, installedAt);
  }

  /** Called on every sign-in: only an account created just now counts as a sign-up. */
  async reportSignUp(advertisingId: string, accountCreatedAt: Date) {
    const createdAt = accountCreatedAt.getTime();
    if (Date.now() - createdAt > SIGN_UP_MAX_AGE_MS) {
      return;
    }
    await this.xConversions.send('SIGN_UP', advertisingId, createdAt);
  }
}
