import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Storage, Bucket } from '@google-cloud/storage';
import { randomUUID } from 'crypto';
import { extname } from 'path';
import { UploadType } from './dto/signed-url.dto';

const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const CONTENT_TYPE_EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

// Top-level folder per upload type; files sit in a folder per user below it.
const UPLOAD_FOLDERS: Record<UploadType, string> = {
  [UploadType.PROFILE]: 'profile',
  [UploadType.POST_IMAGE]: 'posts/images',
};

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export interface UploadSignedUrlResult {
  uploadUrl: string;
  objectName: string;
  publicUrl: string;
  contentType: string;
  /** Send exactly these with the PUT: they are part of the signature. */
  headers: Record<string, string>;
  expiresInSeconds: number;
}

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private storage?: Storage;
  private bucket?: Bucket;
  private bucketName?: string;

  constructor(private readonly config: ConfigService) {}

  private getBucket(): Bucket {
    if (this.bucket) {
      return this.bucket;
    }

    this.bucketName = this.config.get<string>('GCS_BUCKET_NAME', '');
    if (!this.bucketName) {
      throw new ServiceUnavailableException(
        'Image uploads are not configured (GCS_BUCKET_NAME is missing)',
      );
    }

    this.storage = new Storage();
    this.bucket = this.storage.bucket(this.bucketName);
    this.logger.log(`GCS client initialized for bucket "${this.bucketName}"`);
    return this.bucket;
  }

  async generateUploadSignedUrl(
    userId: string,
    fileName: string,
    contentType: string,
    type?: UploadType,
  ): Promise<UploadSignedUrlResult> {
    this.assertImageUpload(fileName, contentType);

    const extension = this.resolveExtension(fileName, contentType);
    const folder = type ? UPLOAD_FOLDERS[type] : 'uploads';
    const objectName = `${folder}/${userId}/${randomUUID()}${extension}`;
    // Older clients only send Content-Type, so nothing more can be signed for them.
    const extensionHeaders: Record<string, string> = type
      ? {
          // GCS itself rejects a bigger file.
          'x-goog-content-length-range': `0,${MAX_IMAGE_BYTES}`,
          // Every upload gets a new name, so a file never changes once saved.
          'cache-control': 'public, max-age=31536000, immutable',
        }
      : {};
    const expiresInSeconds = 15 * 60;

    const bucket = this.getBucket();
    const [uploadUrl] = await bucket.file(objectName).getSignedUrl({
      version: 'v4',
      action: 'write',
      expires: Date.now() + expiresInSeconds * 1000,
      contentType,
      extensionHeaders,
    });

    return {
      uploadUrl,
      objectName,
      publicUrl: `https://storage.googleapis.com/${this.bucketName}/${objectName}`,
      contentType,
      headers: { 'content-type': contentType, ...extensionHeaders },
      expiresInSeconds,
    };
  }

  private assertImageUpload(fileName: string, contentType: string): void {
    if (!ALLOWED_IMAGE_TYPES.has(contentType)) {
      throw new BadRequestException(
        'Only image uploads are allowed (jpeg, png, webp, gif)',
      );
    }

    const extension = extname(fileName).toLowerCase();
    const allowedExtensions = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);

    if (extension && !allowedExtensions.has(extension)) {
      throw new BadRequestException('File name must use a supported image extension');
    }
  }

  private resolveExtension(fileName: string, contentType: string): string {
    const fromContentType = CONTENT_TYPE_EXTENSIONS[contentType];
    if (fromContentType) {
      return fromContentType;
    }

    const fromFileName = extname(fileName).toLowerCase();
    if (fromFileName === '.jpeg') {
      return '.jpg';
    }

    return fromFileName || '.jpg';
  }
}
