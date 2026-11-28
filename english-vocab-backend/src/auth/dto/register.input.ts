import { Field, InputType } from '@nestjs/graphql';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, Length, Matches, MaxLength, MinLength } from 'class-validator';
import { MaxBytes, trimValue } from '../../config/validation';

export const PASSWORD_MIN_LENGTH = 6;
/** bcrypt silently ignores everything after 72 bytes, so longer passwords give a false sense of security. */
export const PASSWORD_MAX_BYTES = 72;

@InputType()
export class RegisterInput {
  @Field()
  @Transform(trimValue(true))
  @IsEmail({}, { message: 'Invalid email address' })
  @MaxLength(254, { message: 'Invalid email address' })
  email: string;

  @Field()
  @Transform(trimValue())
  @IsString()
  @Length(3, 32, { message: 'Username must be between 3 and 32 characters long' })
  @Matches(/^[\p{L}\p{N}_.-]+$/u, { message: 'Username can only contain letters, digits, "_", "." and "-"' })
  name: string;

  @Field()
  @IsString()
  @MinLength(PASSWORD_MIN_LENGTH, { message: `Password must be at least ${PASSWORD_MIN_LENGTH} characters long` })
  @MaxBytes(PASSWORD_MAX_BYTES, { message: `Password must be at most ${PASSWORD_MAX_BYTES} bytes long` })
  password: string;
}
