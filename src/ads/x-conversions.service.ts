import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

// INSTALL exists once the app is connected in X Events Manager; SIGN_UP is added there.
export type XEvent = 'INSTALL' | 'SIGN_UP';

const X_ADS_API = 'https://ads-api.x.com/12';
const TIMEOUT_MS = 5000;

/**
 * X's Conversion API for App Events, which app install campaigns need:
 * https://docs.x.com/x-ads-api/measurement/app-conversions
 * Does nothing unless X_ADS_ACCOUNT_ID and X_APP_CONVERSION_TOKEN are set.
 */
@Injectable()
export class XConversionsService {
  private readonly logger = new Logger(XConversionsService.name);

  constructor(private readonly config: ConfigService) {}

  /** Throws a 502 when X didn't accept the event, so the app tries again later. */
  async send(
    event: XEvent,
    advertisingId: string,
    occurredAt: number,
  ): Promise<void> {
    const accountId = this.config.get<string>('X_ADS_ACCOUNT_ID');
    // A pasted secret often ends with a line break, which no header may contain.
    const token = this.config.get<string>('X_APP_CONVERSION_TOKEN')?.trim();
    if (!accountId || !token) {
      return;
    }

    // Never log the token or the advertising ID.
    let status: number;
    try {
      const response = await fetch(
        `${X_ADS_API}/accounts/${accountId}/measurement/app_conversions`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-App-Conversion-Token': token,
          },
          body: JSON.stringify({
            conversions: [
              {
                app_id: this.config.get<string>(
                  'ANDROID_APP_ID',
                  'com.baazar247.nabz',
                ),
                os_type: 'ANDROID',
                event_name: event,
                // A phone's clock can run ahead.
                conversion_timestamp: Math.min(occurredAt, Date.now()),
                identifiers: [{ device_id: advertisingId }],
                limit_ad_tracking: false,
              },
            ],
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
      );
      status = response.status;
    } catch (error) {
      const reason = error instanceof Error ? error.name : 'unknown error';
      this.logger.warn(`X ${event} not sent: ${reason}`);
      throw new BadGatewayException('Could not reach the ad platform');
    }
    if (status !== 200) {
      this.logger.warn(`X ${event} rejected with status ${status}`);
      throw new BadGatewayException('The ad platform rejected the event');
    }
    this.logger.log(`X ${event} sent`);
  }
}
