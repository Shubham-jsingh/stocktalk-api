import { IsInt, IsPositive, Matches } from 'class-validator';

// Android sends all zeros when the user has deleted their advertising ID.
const ADVERTISING_ID =
  /^(?!0{8}-0{4}-0{4}-0{4}-0{12}$)[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export class ReportSignUpDto {
  @Matches(ADVERTISING_ID, { message: 'advertisingId must be a valid ID' })
  advertisingId: string;
}

export class ReportInstallDto extends ReportSignUpDto {
  // Unix time in milliseconds.
  @IsInt()
  @IsPositive()
  installedAt: number;
}
