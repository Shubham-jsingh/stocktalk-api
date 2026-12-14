import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';

/** What the file is for. It decides the folder the file is saved in. */
export enum UploadType {
  PROFILE = 'profile',
  POST_IMAGE = 'post_image',
}

export class SignedUrlDto {
  @IsString()
  @IsNotEmpty()
  fileName: string;

  @IsString()
  @IsNotEmpty()
  contentType: string;

  // Optional for older clients, whose files keep going to uploads/<userId>/.
  @IsOptional()
  @IsEnum(UploadType, {
    message: `type must be one of: ${Object.values(UploadType).join(', ')}`,
  })
  type?: UploadType;
}
