// src/auth/jwt.strategy.ts
import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ConfigService } from '@nestjs/config';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { User } from '../user/user.entity';
import { UserService } from '../user/user.service';
import { AppEnv } from '../config/env.validation';
import { AccessTokenPayload, JWT_ALGORITHM } from './token.types';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private usersService: UserService,
    config: ConfigService<AppEnv, true>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get('JWT_ACCESS_SECRET', { infer: true }),
      algorithms: [JWT_ALGORITHM],
    });
  }

  async validate(payload: AccessTokenPayload): Promise<User | null> {
    // Only access tokens may authenticate API calls; refresh tokens are signed with a
    // different secret anyway, this is a second line of defence.
    if (payload?.typ !== 'access' || typeof payload.sub !== 'number') return null;

    const user = await this.usersService.findById(payload.sub);
    // Tokens issued before the last password change no longer work.
    if (!user || (payload.ver ?? 0) !== (user.tokenVersion ?? 0)) return null;
    return user;
  }
}
