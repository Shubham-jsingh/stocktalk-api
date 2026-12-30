import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

/** The app has the same limit (PollDraft.MAX_DAYS). */
export const MAX_POLL_DAYS = 365;

export class CreatePollDto {
  // Trimmed first, so "  " is an empty option and "SBI " repeats "SBI".
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value)
      ? value.map((text: unknown) =>
          typeof text === 'string' ? text.trim().replace(/\s+/g, ' ') : text,
        )
      : value,
  )
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(4)
  @IsString({ each: true })
  @MinLength(1, { each: true })
  @MaxLength(40, { each: true })
  @ArrayUnique(
    (text: unknown) => (typeof text === 'string' ? text.toLowerCase() : text),
    { message: 'poll options must be different from each other' },
  )
  options: string[];

  @IsInt()
  @Min(1)
  @Max(MAX_POLL_DAYS)
  durationDays: number;
}

export class VotePollDto {
  @IsUUID()
  optionId: string;
}
