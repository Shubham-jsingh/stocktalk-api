import {
  ArrayMaxSize,
  IsArray,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';

const isSent = (_: unknown, value: unknown) => value !== undefined;

// What an author can change while the post is editable. Anything missing stays as
// it is. There is no title on purpose: a post's headline can't be edited.
export class UpdatePostDto {
  // An empty string clears the description.
  @ValidateIf(isSent)
  @IsString()
  @MaxLength(10000)
  body?: string;

  // Null removes the image.
  @IsOptional()
  @IsUrl({}, { message: 'imageUrl must be a valid URL' })
  imageUrl?: string | null;

  // Replaces every link. An empty list removes them.
  @ValidateIf(isSent)
  @IsArray()
  @ArrayMaxSize(10)
  @IsUrl({}, { each: true, message: 'each link must be a valid URL' })
  links?: string[];

  // Null removes the tag.
  @IsOptional()
  @IsUUID()
  sectorId?: string | null;

  // Null removes the tag.
  @IsOptional()
  @IsUUID()
  stockId?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  mentionedUserIds?: string[];
}
