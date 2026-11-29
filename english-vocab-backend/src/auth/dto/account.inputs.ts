import { applyDecorators } from '@nestjs/common';
import { Field, InputType } from '@nestjs/graphql';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, Length, Matches, MaxLength, MinLength } from 'class-validator';
import { MaxBytes, trimValue } from '../../config/validation';
import { PASSWORD_MAX_BYTES, PASSWORD_MIN_LENGTH } from './register.input';

/** The same rules as at registration. */
const NewPassword = () =>
  applyDecorators(
    IsString(),
    MinLength(PASSWORD_MIN_LENGTH, { message: `Password must be at least ${PASSWORD_MIN_LENGTH} characters long` }),
    MaxBytes(PASSWORD_MAX_BYTES, { message: `Password must be at most ${PASSWORD_MAX_BYTES} bytes long` }),
  );

/** An existing password: only compared with the stored hash, so just bounded. */
const CurrentPassword = () =>
  applyDecorators(IsString(), IsNotEmpty({ message: 'Password is required' }), MaxLength(1024));

@InputType()
export class ChangePasswordInput {
  @Field()
  @CurrentPassword()
  currentPassword: string;

  @Field()
  @NewPassword()
  newPassword: string;
}

@InputType()
export class ChangeUsernameInput {
  @Field()
  @Transform(trimValue())
  @IsString()
  @Length(3, 32, { message: 'Username must be between 3 and 32 characters long' })
  @Matches(/^[\p{L}\p{N}_.-]+$/u, { message: 'Username can only contain letters, digits, "_", "." and "-"' })
  name: string;
}

@InputType()
export class DeleteAccountInput {
  @Field()
  @CurrentPassword()
  password: string;
}

@InputType()
export class RequestPasswordResetInput {
  @Field()
  @Transform(trimValue(true))
  @IsEmail({}, { message: 'Invalid email address' })
  @MaxLength(254, { message: 'Invalid email address' })
  email: string;
}

@InputType()
export class ResetPasswordInput {
  @Field()
  @Transform(trimValue(true))
  @IsEmail({}, { message: 'Invalid email address' })
  @MaxLength(254, { message: 'Invalid email address' })
  email: string;

  @Field()
  @Transform(trimValue())
  @Matches(/^\d{6}$/, { message: 'Enter the 6-digit code from the email' })
  code: string;

  @Field()
  @NewPassword()
  newPassword: string;
}
