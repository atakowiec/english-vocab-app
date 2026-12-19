import { ConflictException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../user/user.entity';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { RegisterInput } from './dto/register.input';
import { UserService } from '../user/user.service';
import { AuthPayload } from './dto/auth-payload.dto';
import { AppEnv } from '../config/env.validation';
import { ACCESS_TOKEN_TTL, JWT_ALGORITHM, REFRESH_TOKEN_TTL, RefreshTokenPayload } from './token.types';
import { countAuthEvent } from '../metrics/metrics';

/**
 * Compared against when the email does not exist, so a failed login takes the same time
 * whether or not the account exists (prevents user enumeration through response timing).
 */
const DUMMY_PASSWORD_HASH = '$2b$10$BZAz9cFGreEpMX/vEbf6eeiivOKMuNRRhthYK0H26puwlkEOamSDO';

type RegisterErrors = { name?: string; email?: string; password?: string };

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(User) private usersRepo: Repository<User>,
    private readonly userService: UserService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService<AppEnv, true>,
  ) {}

  static normalizeEmail(email: string): string {
    return (email ?? '').trim().toLowerCase();
  }

  async register(input: RegisterInput): Promise<boolean> {
    const email = AuthService.normalizeEmail(input.email);
    const name = (input.name ?? '').trim();
    const password = input.password ?? '';

    // Format rules (email, name, password length) are checked by RegisterInput's class-validator
    // decorators in the global ValidationPipe; this method only deals with uniqueness.
    this.logger.log(`Register attempt: name=${name}`);
    const conflictErrors: RegisterErrors = {};
    if (await this.usersRepo.findOne({ where: { email } })) {
      conflictErrors.email = 'Email already exists';
    }

    if (await this.usersRepo.findOne({ where: { name } })) {
      conflictErrors.name = 'Name already exists';
    }

    if (conflictErrors.email || conflictErrors.name) {
      this.logger.warn(`Registration conflict for name=${name}: ${Object.keys(conflictErrors).join(', ')}`);
      countAuthEvent('register_conflict');
      throw new ConflictException(conflictErrors);
    }

    const hashed = await bcrypt.hash(password, 10);
    await this.usersRepo.save({ email, name, password: hashed });
    this.logger.log(`User registered: name=${name}`);
    countAuthEvent('register');
    return true;
  }

  async validateUser(email: string, password: string): Promise<User> {
    const normalizedEmail = AuthService.normalizeEmail(email);
    const user = normalizedEmail ? await this.usersRepo.findOne({ where: { email: normalizedEmail } }) : null;
    const passwordMatches = await bcrypt.compare(password ?? '', user?.password ?? DUMMY_PASSWORD_HASH);

    if (user && passwordMatches) {
      this.logger.log(`User validated: id=${user.id}`);
      countAuthEvent('login');
      return user;
    }

    this.logger.warn('Invalid login attempt');
    countAuthEvent('login_failed');
    throw new UnauthorizedException({
      general: 'Invalid credentials',
    });
  }

  async login(user: User): Promise<AuthPayload> {
    this.logger.log(`Issuing tokens for user id=${user.id}`);

    // Access and refresh tokens use different secrets and carry a "typ" claim,
    // so neither can be used in place of the other.
    const accessToken = await this.jwtService.signAsync(
      { sub: user.id, email: user.email, typ: 'access', ver: user.tokenVersion ?? 0 },
      {
        secret: this.config.get('JWT_ACCESS_SECRET', { infer: true }),
        expiresIn: ACCESS_TOKEN_TTL,
        algorithm: JWT_ALGORITHM,
      },
    );
    const refreshToken = await this.jwtService.signAsync(
      { sub: user.id, typ: 'refresh', ver: user.tokenVersion ?? 0 },
      {
        secret: this.config.get('JWT_REFRESH_SECRET', { infer: true }),
        expiresIn: REFRESH_TOKEN_TTL,
        algorithm: JWT_ALGORITHM,
      },
    );

    return { accessToken, refreshToken, user };
  }

  async verifyRefreshToken(refreshToken: string): Promise<AuthPayload> {
    try {
      return await this.checkRefreshToken(refreshToken);
    } catch (error) {
      countAuthEvent('refresh_failed');
      throw error;
    }
  }

  private async checkRefreshToken(refreshToken: string): Promise<AuthPayload> {
    if (!refreshToken) {
      this.logger.warn('Refresh token is missing');
      throw new UnauthorizedException('Refresh token is missing');
    }

    let payload: RefreshTokenPayload;
    try {
      payload = await this.jwtService.verifyAsync<RefreshTokenPayload>(refreshToken, {
        secret: this.config.get('JWT_REFRESH_SECRET', { infer: true }),
        algorithms: [JWT_ALGORITHM],
      });
    } catch {
      // Expired, malformed or signed with another secret (e.g. an access token).
      this.logger.warn('Invalid refresh token');
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (payload?.typ !== 'refresh' || typeof payload.sub !== 'number') {
      this.logger.warn('Token is not a refresh token');
      throw new UnauthorizedException('Invalid refresh token');
    }

    const user = await this.userService.findById(payload.sub);
    if (!user) {
      this.logger.warn(`Refresh token user not found: id=${payload.sub}`);
      throw new UnauthorizedException('User not found');
    }

    // Issued before the last password change.
    if ((payload.ver ?? 0) !== (user.tokenVersion ?? 0)) {
      this.logger.warn(`Outdated refresh token for user id=${user.id}`);
      throw new UnauthorizedException('Invalid refresh token');
    }

    return await this.login(user);
  }
}
