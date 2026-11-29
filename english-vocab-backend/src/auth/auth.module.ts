import { Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthResolver } from './auth.resolver';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../user/user.entity';
import { UserModule } from '../user/user.module';
import { JwtStrategy } from './jwt.strategy';
import { AccountService } from './account.service';
import { AccountResolver } from './account.resolver';
import { MailModule } from '../mail/mail.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([User]),
    // No default secret on purpose: AuthService and JwtStrategy pass the access/refresh
    // secret explicitly, so a token can never be signed or verified with the wrong one.
    JwtModule.register({}),
    UserModule,
    MailModule,
  ],
  providers: [AuthService, AuthResolver, JwtStrategy, AccountService, AccountResolver],
})
export class AuthModule {}
