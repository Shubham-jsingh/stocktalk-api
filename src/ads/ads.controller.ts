import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import type { AuthUser } from '../auth/interfaces/auth-user';
import { AdsService } from './ads.service';
import { ReportInstallDto, ReportSignUpDto } from './dto/ad-conversion.dto';

@Controller('ads')
export class AdsController {
  constructor(private readonly adsService: AdsService) {}

  // Public: the app reports an install when it first opens, before sign-in.
  @Public()
  @Post('install')
  @HttpCode(HttpStatus.NO_CONTENT)
  install(@Body() dto: ReportInstallDto): Promise<void> {
    return this.adsService.reportInstall(dto.advertisingId, dto.installedAt);
  }

  @Post('sign-up')
  @HttpCode(HttpStatus.NO_CONTENT)
  signUp(
    @GetUser() auth: AuthUser,
    @Body() dto: ReportSignUpDto,
  ): Promise<void> {
    return this.adsService.reportSignUp(dto.advertisingId, auth.user.createdAt);
  }
}
