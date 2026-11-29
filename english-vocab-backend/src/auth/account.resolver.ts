import { Args, Mutation, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { GqlAuthGuard } from './auth.guard';
import { GqlThrottlerGuard } from './gql-throttler.guard';
import { CurrentUser } from './current-user.decorator';
import { User } from '../user/user.entity';
import { AccountService } from './account.service';
import { AuthPayload } from './dto/auth-payload.dto';
import {
  ChangePasswordInput,
  ChangeUsernameInput,
  DeleteAccountInput,
  RequestPasswordResetInput,
  ResetPasswordInput,
} from './dto/account.inputs';

const ONE_MINUTE = 60_000;
const ONE_HOUR = 60 * ONE_MINUTE;

@Resolver()
@UseGuards(GqlThrottlerGuard)
export class AccountResolver {
  constructor(private readonly accountService: AccountService) {}

  @Mutation(() => AuthPayload)
  @UseGuards(GqlAuthGuard)
  @Throttle({ default: { limit: 5, ttl: ONE_MINUTE } })
  async changePassword(@CurrentUser() user: User, @Args('input') input: ChangePasswordInput): Promise<AuthPayload> {
    return await this.accountService.changePassword(user, input.currentPassword, input.newPassword);
  }

  @Mutation(() => User)
  @UseGuards(GqlAuthGuard)
  @Throttle({ default: { limit: 10, ttl: ONE_HOUR } })
  async changeUsername(@CurrentUser() user: User, @Args('input') input: ChangeUsernameInput): Promise<User> {
    return await this.accountService.changeUsername(user, input.name);
  }

  /** The device's IANA time zone (e.g. "Europe/Warsaw"), sent by the app when it starts. */
  @Mutation(() => Boolean)
  @UseGuards(GqlAuthGuard)
  @Throttle({ default: { limit: 20, ttl: ONE_HOUR } })
  async updateTimezone(@CurrentUser() user: User, @Args('timezone') timezone: string): Promise<boolean> {
    return await this.accountService.updateTimezone(user, timezone);
  }

  @Mutation(() => Boolean)
  @UseGuards(GqlAuthGuard)
  @Throttle({ default: { limit: 5, ttl: ONE_MINUTE } })
  async deleteAccount(@CurrentUser() user: User, @Args('input') input: DeleteAccountInput): Promise<boolean> {
    return await this.accountService.deleteAccount(user, input.password);
  }

  /** Emails a reset code; always true, whether or not the address has an account. */
  @Mutation(() => Boolean)
  @Throttle({ default: { limit: 5, ttl: ONE_HOUR } })
  async requestPasswordReset(@Args('input') input: RequestPasswordResetInput): Promise<boolean> {
    return await this.accountService.requestPasswordReset(input.email);
  }

  @Mutation(() => AuthPayload)
  @Throttle({ default: { limit: 10, ttl: ONE_HOUR } })
  async resetPassword(@Args('input') input: ResetPasswordInput): Promise<AuthPayload> {
    return await this.accountService.resetPassword(input.email, input.code, input.newPassword);
  }
}
