import { BadRequestException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { UploadType } from './dto/signed-url.dto';
import { StorageService } from './storage.service';

interface SignedUrlOptions {
  contentType: string;
  extensionHeaders: Record<string, string>;
}

const getSignedUrl = jest.fn<Promise<[string]>, [SignedUrlOptions]>();
const file = jest.fn<{ getSignedUrl: typeof getSignedUrl }, [string]>(() => ({
  getSignedUrl,
}));

jest.mock('@google-cloud/storage', () => ({
  Storage: class {
    bucket() {
      return { file };
    }
  },
}));

describe('StorageService signed upload URLs', () => {
  const uuid = '[0-9a-f-]{36}';
  let service: StorageService;

  beforeEach(() => {
    jest.clearAllMocks();
    getSignedUrl.mockResolvedValue(['https://signed.example']);
    service = new StorageService({
      get: () => 'test-bucket',
    } as unknown as ConfigService);
  });

  it.each([
    [UploadType.PROFILE, 'profile'],
    [UploadType.POST_IMAGE, 'posts/images'],
    [undefined, 'uploads'],
  ])('saves %s files under %s/<userId>/', async (type, folder) => {
    const result = await service.generateUploadSignedUrl(
      'user1',
      'photo.jpg',
      'image/jpeg',
      type,
    );

    expect(result.objectName).toMatch(
      new RegExp(`^${folder}/user1/${uuid}\\.jpg$`),
    );
    expect(file).toHaveBeenCalledWith(result.objectName);
    expect(result.publicUrl).toBe(
      `https://storage.googleapis.com/test-bucket/${result.objectName}`,
    );
  });

  it('returns exactly the headers it signed', async () => {
    const result = await service.generateUploadSignedUrl(
      'user1',
      'photo.jpg',
      'image/jpeg',
      UploadType.POST_IMAGE,
    );

    const signed = getSignedUrl.mock.calls[0][0];
    expect(result.headers).toEqual({
      'content-type': signed.contentType,
      ...signed.extensionHeaders,
    });
    expect(result.headers['x-goog-content-length-range']).toBe('0,10485760');
  });

  it('asks older clients for nothing but Content-Type', async () => {
    const result = await service.generateUploadSignedUrl(
      'user1',
      'photo.jpg',
      'image/jpeg',
    );
    expect(result.headers).toEqual({ 'content-type': 'image/jpeg' });
  });

  it('rejects files that are not images', async () => {
    await expect(
      service.generateUploadSignedUrl(
        'user1',
        'clip.mp4',
        'video/mp4',
        UploadType.POST_IMAGE,
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
