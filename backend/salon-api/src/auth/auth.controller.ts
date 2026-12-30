import { Body, Controller, Get, Header, HttpCode, HttpStatus, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { type AuthContext, CurrentAuth, Public, SignedIn } from '../access/access.decorators.js';
import { ApiEnvelope } from '../common/api/response.js';
import { ApiException } from '../common/exceptions/api.exception.js';
import { RateLimit } from '../common/rate-limit/rate-limit.guard.js';
import { ACCESS_TOKEN_SECONDS, AccessTokenService } from './access-token.service.js';
import { AccountDeletionService } from './account-deletion.service.js';
import { AuthResultDto, ChangePasswordDto, CurrentUserDto, DeleteAccountDto, EmailDto, LoginDto, RegisterDto, ResetPasswordDto, TokenDto } from './auth.dto.js';
import { AuthService } from './auth.service.js';
import { clearRefreshCookie, readRefreshCookie, setRefreshCookie, TrustedOriginGuard } from './refresh-cookie.js';
import { type IssuedSession, SessionService } from './session.service.js';

const MINUTES = 60;
const HOUR = 60 * MINUTES;
// IP limits are generous because mobile networks put many customers behind one address.

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly tokens: AccessTokenService,
    private readonly deletion: AccountDeletionService,
  ) {}

  @Post('register')
  @Public()
  @UseGuards(TrustedOriginGuard)
  @RateLimit({ by: 'ip', limit: 30, windowSeconds: HOUR })
  @Header('Cache-Control', 'no-store')
  @ApiEnvelope(AuthResultDto, HttpStatus.CREATED)
  async register(@Body() dto: RegisterDto, @Res({ passthrough: true }) response: Response): Promise<AuthResultDto> {
    return this.signIn(await this.auth.register(dto), response);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Public()
  // Otherwise another site could sign a visitor in to the attacker's account.
  @UseGuards(TrustedOriginGuard)
  @RateLimit(
    { by: 'email-ip', limit: 10, windowSeconds: 15 * MINUTES },
    // High, because anyone can use it up and lock the owner out.
    { by: 'email', limit: 200, windowSeconds: 15 * MINUTES },
    { by: 'ip', limit: 100, windowSeconds: 15 * MINUTES },
  )
  @Header('Cache-Control', 'no-store')
  @ApiEnvelope(AuthResultDto)
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) response: Response): Promise<AuthResultDto> {
    return this.signIn(await this.auth.login(dto), response);
  }

  /** Uses the refresh cookie, which is replaced on every call. */
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Public()
  @UseGuards(TrustedOriginGuard)
  @Header('Cache-Control', 'no-store')
  @ApiCookieAuth()
  @ApiEnvelope(AuthResultDto)
  async refresh(@Req() request: Request, @Res({ passthrough: true }) response: Response): Promise<AuthResultDto> {
    const presented = readRefreshCookie(request);
    if (!presented) throw new ApiException(HttpStatus.UNAUTHORIZED, 'SESSION_EXPIRED', 'Sign in to continue.');
    try {
      return await this.signIn(await this.sessions.rotate(presented), response);
    } catch (error) {
      // On a 409 another tab already stored a newer cookie, which must be kept.
      if (error instanceof ApiException && error.code === 'SESSION_EXPIRED') clearRefreshCookie(response);
      throw error;
    }
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @Public()
  @UseGuards(TrustedOriginGuard)
  @ApiCookieAuth()
  @ApiEnvelope()
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response): Promise<void> {
    const presented = readRefreshCookie(request);
    if (presented) await this.sessions.revokeByToken(presented);
    clearRefreshCookie(response);
  }

  @Post('verify')
  @HttpCode(HttpStatus.OK)
  @Public()
  @RateLimit({ by: 'ip', limit: 60, windowSeconds: HOUR })
  @ApiEnvelope()
  async verify(@Body() dto: TokenDto): Promise<void> {
    await this.auth.verifyEmail(dto.token);
  }

  @Post('resend-verification')
  @HttpCode(HttpStatus.ACCEPTED)
  @SignedIn()
  @RateLimit({ by: 'user', limit: 5, windowSeconds: HOUR })
  @ApiEnvelope(undefined, HttpStatus.ACCEPTED)
  async resendVerification(@CurrentAuth() auth: AuthContext): Promise<void> {
    await this.auth.resendVerification(auth.userId);
  }

  @Post('forgot-password')
  @HttpCode(HttpStatus.ACCEPTED)
  @Public()
  @RateLimit({ by: 'email-ip', limit: 5, windowSeconds: HOUR }, { by: 'email', limit: 20, windowSeconds: HOUR }, { by: 'ip', limit: 60, windowSeconds: HOUR })
  @ApiEnvelope(undefined, HttpStatus.ACCEPTED)
  async forgotPassword(@Body() dto: EmailDto): Promise<void> {
    await this.auth.forgotPassword(dto.email);
  }

  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @Public()
  @RateLimit({ by: 'ip', limit: 60, windowSeconds: HOUR })
  @ApiEnvelope()
  async resetPassword(@Body() dto: ResetPasswordDto): Promise<void> {
    await this.auth.resetPassword(dto);
  }

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @SignedIn()
  @RateLimit({ by: 'user', limit: 10, windowSeconds: HOUR })
  @ApiEnvelope()
  async changePassword(@CurrentAuth() auth: AuthContext, @Body() dto: ChangePasswordDto): Promise<void> {
    await this.auth.changePassword(auth.userId, auth.sessionId, dto);
  }

  /** Cannot be undone. */
  @Post('delete-account')
  @HttpCode(HttpStatus.OK)
  @SignedIn()
  @RateLimit({ by: 'user', limit: 10, windowSeconds: HOUR })
  @ApiEnvelope()
  async deleteAccount(
    @CurrentAuth() auth: AuthContext,
    @Body() { password }: DeleteAccountDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.deletion.delete(auth.userId, password);
    clearRefreshCookie(response);
  }

  @Get('me')
  @SignedIn()
  @Header('Cache-Control', 'no-store')
  @ApiEnvelope(CurrentUserDto)
  me(@CurrentAuth() auth: AuthContext): Promise<CurrentUserDto> {
    return this.auth.currentUser(auth.userId);
  }

  private async signIn(session: IssuedSession, response: Response): Promise<AuthResultDto> {
    const [accessToken, user] = await Promise.all([this.tokens.sign(session), this.auth.currentUser(session.userId)]);
    setRefreshCookie(response, session);
    return { accessToken, expiresIn: ACCESS_TOKEN_SECONDS, user };
  }
}
