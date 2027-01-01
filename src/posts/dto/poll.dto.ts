import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  Validate,
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';

/** The app has the same limits (PollDraft.lasting). */
export const MAX_POLL_DAYS = 7;
const MAX_POLL_HOURS = MAX_POLL_DAYS * 24;

/** How long a poll runs, in hours. */
export function pollHours(poll: CreatePollDto): number {
  return poll.durationDays * 24 + (poll.durationHours ?? 0);
}

@ValidatorConstraint({ name: 'pollLength' })
class PollLength implements ValidatorConstraintInterface {
  validate(_days: unknown, { object }: ValidationArguments): boolean {
    const hours = pollHours(object as CreatePollDto);
    return hours >= 1 && hours <= MAX_POLL_HOURS;
  }

  defaultMessage(): string {
    return `a poll must run for at least 1 hour and at most ${MAX_POLL_DAYS} days`;
  }
}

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
  @Min(0)
  @Max(MAX_POLL_DAYS)
  @Validate(PollLength)
  durationDays: number;

  // Added to durationDays. Apps that only know whole days don't send it.
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(23)
  durationHours?: number;
}

export class VotePollDto {
  @IsUUID()
  optionId: string;
}
