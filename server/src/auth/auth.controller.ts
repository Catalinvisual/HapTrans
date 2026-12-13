import { Controller, Post, Body, Get, Header, HttpCode, UseGuards, Request, Response, Logger, UnauthorizedException } from '@nestjs/common';
import { createHash } from 'crypto';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { IsEmail, IsString, MinLength, IsOptional, IsEnum } from 'class-validator';
import { UserRole } from '../users/user.entity';

class LoginDto {
  @IsEmail() email: string;
  @IsString() password: string;
  @IsOptional() rememberMe?: boolean;
}

class RegisterDto {
  @IsEmail() email: string;
  @IsString() @MinLength(8) password: string;
  @IsString() name: string;
  @IsOptional() @IsEnum(UserRole) role?: UserRole;
  @IsOptional() grossSalary?: number;
  @IsOptional() dailyRate?: number;
}

@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  /**
   * The driver APK cannot use the web session cookie, so it identifies itself
   * and receives the rotating refresh token in the response body. Web clients
   * keep the HttpOnly cookie and never see the token in JavaScript.
   */
  private isMobileClient(req: any): boolean {
    return String(req?.headers?.['x-client-platform'] || '').toLowerCase() === 'mobile';
  }

  /** SHA-256 of the APK actually served, so the driver app can reject a
   * corrupted or tampered download before offering installation. */
  private apkSha256(file: string): string | null {
    try {
      // The published APK lives in apk/, which survives the image build;
      // uploads/ is excluded from it and is only a local fallback.
      const candidates = [
        join(process.cwd(), 'apk', file),
        join(process.cwd(), 'uploads', file),
        join(__dirname, '..', '..', 'apk', file),
        join(__dirname, '..', '..', 'uploads', file),
      ];
      const path = candidates.find((candidate) => existsSync(candidate));
      if (!path) return null;
      return createHash('sha256').update(readFileSync(path)).digest('hex');
    } catch {
      return null;
    }
  }

  @Post('login')
  async login(@Body() dto: LoginDto, @Request() req: any, @Response() res: any) {
    const userAgent = req.headers['user-agent'] || 'Unknown Device';
    const ip = req.ip || req.connection.remoteAddress;

    // The TMS is a 12-hour session; only the mobile app (which identifies
    // itself) keeps the rolling 90-day session.
    const client = this.isMobileClient(req) ? 'mobile' : 'tms';
    const result = await this.authService.login(dto.email, dto.password, userAgent, ip, client);
    
    // Set HttpOnly Cookie for Refresh Token. The TMS runs on its own Railway
    // host, so the cookie is cross-site and must be SameSite=None to be stored
    // by the browser at all; the body token below covers browsers that block
    // third-party cookies entirely.
    res.cookie('refresh_token', result.refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production', // true if https
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
      expires: result.expiresAt,
    });

    return res.json({
      access_token: result.accessToken,
      user: result.user,
      // Age of the password, so the TMS can ask for a renewal right away.
      password: result.password,
      refresh_token: result.refreshToken,
      refresh_token_expires_at: result.expiresAt.toISOString(),
    });
  }

  @Post('refresh')
  // The driver app treats a renewal as successful only on 200, and it may keep
  // an already-installed build for months, so the route must answer 200 (Nest
  // would otherwise use 201 for a POST).
  @HttpCode(200)
  async refresh(@Request() req: any, @Response() res: any) {
    // Mobile sends the rotating token in the body; the web keeps using its
    // HttpOnly cookie. Both resolve to the same session store.
    const bodyToken = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : null;
    const refreshToken = bodyToken || req.cookies['refresh_token'];
    if (!refreshToken) {
      return res.status(401).json({ message: 'No refresh token provided' });
    }

    const userAgent = req.headers['user-agent'] || 'Unknown Device';
    const ip = req.ip || req.connection.remoteAddress;
    const mobile = this.isMobileClient(req) || !!bodyToken;

    try {
      const result = await this.authService.refreshToken(
        refreshToken,
        userAgent,
        ip,
        mobile ? 'mobile' : 'tms',
      );

      // Set NEW HttpOnly Cookie (Token Rotation)
      res.cookie('refresh_token', result.refreshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
        expires: result.expiresAt,
      });

      return res.json({
        access_token: result.accessToken,
        user: result.user,
        // The browser needs the deadline too, so an idle tab can sign out when
        // the 12-hour TMS session ends.
        refresh_token_expires_at: result.expiresAt.toISOString(),
        ...(mobile ? { refresh_token: result.refreshToken } : {}),
      });
    } catch (e: any) {
      if (!(e instanceof UnauthorizedException)) {
        // A DB or network failure is not proof that the refresh token is
        // invalid. Returning 401 here would make every client discard a valid
        // 90-day session during a transient backend problem.
        new Logger('AuthRefresh').error(
          `rotation failed: ${e?.code || e?.name}: ${String(e?.message || '').slice(0, 300)}`,
        );
        return res.status(503).json({ message: 'Temporary authentication failure' });
      }
      // Clear the cookie only when the session itself was rejected.
      res.clearCookie('refresh_token');
      return res.status(401).json({ message: e.message || 'Invalid refresh token' });
    }
  }

  @Post('logout')
  async logout(@Request() req: any, @Response() res: any) {
    const refreshToken = typeof req.body?.refreshToken === 'string'
      ? req.body.refreshToken
      : req.cookies['refresh_token'];
    if (refreshToken) {
      await this.authService.revokeRefreshToken(refreshToken, 'User Logout');
    }
    res.clearCookie('refresh_token');
    return res.json({ success: true });
  }

  @Post('logout-all')
  @UseGuards(JwtAuthGuard)
  async logoutAll(@Request() req: any, @Response() res: any) {
    await this.authService.revokeAllSessions(req.user.id, 'User Triggered Logout All');
    res.clearCookie('refresh_token');
    return res.json({ success: true });
  }

  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  getMe(@Request() req: any) {
    return req.user;
  }

  @Get('password-status')
  @UseGuards(JwtAuthGuard)
  passwordStatus(@Request() req: any) {
    return this.authService.passwordStatus(req.user.id);
  }

  @Post('change-password')
  @UseGuards(JwtAuthGuard)
  async changePassword(@Request() req: any, @Response() res: any, @Body() dto: any) {
    await this.authService.changePassword(req.user.id, dto.oldPassword, dto.newPassword);
    // User must login again since all sessions revoked
    res.clearCookie('refresh_token');
    return res.json({ success: true });
  }

  @Post('fcm-token')
  @UseGuards(JwtAuthGuard)
  async saveFcmToken(@Request() req: any, @Body() body: { fcmToken: string }) {
    const logger = new Logger('FCMToken');
    logger.log(`Saving FCM token for user ${req.user.id}: ${body.fcmToken?.substring(0, 20)}...`);
    await this.authService.saveFcmToken(req.user.id, body.fcmToken);
    return { success: true };
  }

  @Get('app-version')
  @Header('Cache-Control', 'no-store, no-cache, max-age=0, must-revalidate')
  getAppVersion() {
    const apk = 'HapTrans-v37.apk';
    const versionCode = 37;
    const versionName = '1.0.37';
    return {
      // Legacy fields stay for v21 clients; new clients compare latestVersionCode.
      latestVersionCode: versionCode,
      latestVersionName: versionName,
      versionCode,
      versionName,
      url: `https://haptrans-production.up.railway.app/uploads/${apk}`,
      sha256: this.apkSha256(apk),
      mandatory: false,
      message: {
        ro: 'O nouă versiune a aplicației este disponibilă! Vă rugăm să actualizați.',
        en: 'A new version of the app is available! Please update.',
        nl: 'Er is een nieuwe versie van de app beschikbaar! Werk deze alstublieft bij.',
        de: 'Eine neue Version der App ist verfügbar! Bitte aktualisieren Sie.',
        fr: 'Une nouvelle version de l\'application est disponible ! Veuillez la mettre à jour.',
        es: '¡Hay una nueva versión de la aplicación disponible! Por favor actualice.',
        pl: 'Nowa wersja aplikacji jest dostępna! Zaktualizuj aplikację.'
      }
    };
  }
}
