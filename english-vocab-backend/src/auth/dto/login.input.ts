import { Field, InputType } from '@nestjs/graphql';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { trimValue } from '../../config/validation';

@InputType()
export class LoginInput {
  @Field()
  @Transform(trimValue(true))
  @IsString()
  @IsNotEmpty({ message: 'Email is required' })
  @MaxLength(254)
  email: string;

  @Field()
  @IsString()
  @IsNotEmpty({ message: 'Password is required' })
  // Long enough for any real password; stops huge strings from reaching bcrypt.
  @MaxLength(1024)
  password: string;
}
