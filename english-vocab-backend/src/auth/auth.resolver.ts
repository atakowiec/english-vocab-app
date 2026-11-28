import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { RegisterInput } from './dto/register.input';
import { LoginInput } from './dto/login.input';
import { AuthPayload } from './dto/auth-payload.dto';
import { GqlThrottlerGuard } from './gql-throttler.guard';

const ONE_MINUTE = 60_000;
const ONE_HOUR = 60 * ONE_MINUTE;

@Resolver()
@UseGuards(GqlThrottlerGuard)
export class AuthResolver {
  constructor(private authService: AuthService) {}

  @Query(() => String)
  hello(): string {
    return 'Hello from GraphQL!';
  }

  @Mutation(() => Boolean)
  @Throttle({ default: { limit: 5, ttl: ONE_HOUR } })
  async register(@Args('input') input: RegisterInput): Promise<boolean> {
    return await this.authService.register(input);
  }

  @Mutation(() => AuthPayload)
  @Throttle({ default: { limit: 10, ttl: ONE_MINUTE } })
  async login(@Args('input') input: LoginInput): Promise<AuthPayload> {
    const user = await this.authService.validateUser(input.email, input.password);
    return await this.authService.login(user);
  }

  // A mutation: it issues new tokens (it changes state), and queries can be cached or sent via GET.
  @Mutation(() => AuthPayload)
  @Throttle({ default: { limit: 20, ttl: ONE_MINUTE } })
  async refreshToken(@Args('refreshToken') refreshToken: string): Promise<AuthPayload> {
    return this.authService.verifyRefreshToken(refreshToken);
  }
}
