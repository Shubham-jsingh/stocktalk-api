import { BadGatewayException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { AdsService } from './ads.service';
import { ReportInstallDto } from './dto/ad-conversion.dto';
import { XConversionsService } from './x-conversions.service';

const adId = '38400000-8cf0-11bd-b23e-10b96e40000d';
const hour = 60 * 60 * 1000;
const now = 1_800_000_000_000;

describe('AdsService', () => {
  const fetchMock = jest.fn<
    Promise<{ status: number }>,
    [string, RequestInit]
  >();
  const realFetch = global.fetch;
  let env: Record<string, string>;
  let service: AdsService;

  beforeEach(() => {
    jest.spyOn(Date, 'now').mockReturnValue(now);
    global.fetch = fetchMock as never;
    fetchMock.mockReset().mockResolvedValue({ status: 200 });
    env = { X_ADS_ACCOUNT_ID: 'acc1', X_APP_CONVERSION_TOKEN: 'secret\n' };
    service = new AdsService(
      new XConversionsService({
        get: (key: string, fallback?: string) => env[key] ?? fallback,
      } as unknown as ConfigService),
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
    global.fetch = realFetch;
  });

  const sent = () =>
    (
      JSON.parse(fetchMock.mock.calls[0][1].body as string) as {
        conversions: Record<string, unknown>[];
      }
    ).conversions[0];

  it('sends an install the way X documents it', async () => {
    await service.reportInstall(adId, now - hour);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      'https://ads-api.x.com/12/accounts/acc1/measurement/app_conversions',
    );
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ 'X-App-Conversion-Token': 'secret' });
    expect(sent()).toEqual({
      app_id: 'com.baazar247.nabz',
      os_type: 'ANDROID',
      event_name: 'INSTALL',
      conversion_timestamp: now - hour,
      identifiers: [{ device_id: adId }],
      limit_ad_tracking: false,
    });
  });

  it('never sends a time in the future', async () => {
    await service.reportInstall(adId, now + hour);
    expect(sent().conversion_timestamp).toBe(now);
  });

  it('ignores old installs and existing accounts', async () => {
    await service.reportInstall(adId, now - 8 * 24 * hour);
    await service.reportSignUp(adId, new Date(now - 25 * hour));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends a sign-up for a new account', async () => {
    await service.reportSignUp(adId, new Date(now - 1000));
    expect(sent()).toMatchObject({
      event_name: 'SIGN_UP',
      conversion_timestamp: now - 1000,
    });
  });

  it.each(['X_ADS_ACCOUNT_ID', 'X_APP_CONVERSION_TOKEN'])(
    'does nothing without %s',
    async (key) => {
      delete env[key];
      await service.reportInstall(adId, now);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('fails when X rejects the event or is unreachable, so the app retries', async () => {
    fetchMock.mockResolvedValueOnce({ status: 401 });
    await expect(service.reportInstall(adId, now)).rejects.toThrow(
      BadGatewayException,
    );
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await expect(service.reportInstall(adId, now)).rejects.toThrow(
      BadGatewayException,
    );
  });

  it.each([
    [adId, now, true],
    ['00000000-0000-0000-0000-000000000000', now, false],
    ['not-an-id', now, false],
    [adId, -1, false],
    [adId, 'soon', false],
  ])('validates %s at %s', (advertisingId, installedAt, ok) => {
    const dto = plainToInstance(ReportInstallDto, {
      advertisingId,
      installedAt,
    });
    expect(validateSync(dto).length === 0).toBe(ok);
  });
});
