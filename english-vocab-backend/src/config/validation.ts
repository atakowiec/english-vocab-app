import { BadRequestException, ValidationError, ValidationPipe } from '@nestjs/common';
import { registerDecorator, ValidationOptions } from 'class-validator';

/** First error message per field, e.g. `{ email: 'Invalid email address' }` - the shape the app's forms show. */
export function toFieldErrors(errors: ValidationError[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (const error of errors) {
    const message = Object.values(error.constraints ?? {})[0];
    if (message) result[error.property] = message;
    else if (error.children?.length) Object.assign(result, toFieldErrors(error.children));
  }
  return result;
}

/** Global pipe: validates DTOs decorated with class-validator and applies their @Transform()s. */
export function createValidationPipe() {
  return new ValidationPipe({
    transform: true,
    whitelist: true,
    exceptionFactory: (errors) => new BadRequestException(toFieldErrors(errors)),
  });
}

/** Max length in UTF-8 bytes (bcrypt ignores everything after 72 bytes). */
export function MaxBytes(max: number, options?: ValidationOptions): PropertyDecorator {
  return (target: object, propertyName: string | symbol) =>
    registerDecorator({
      name: 'maxBytes',
      target: target.constructor,
      propertyName: String(propertyName),
      constraints: [max],
      options,
      validator: {
        validate: (value: unknown) => typeof value === 'string' && Buffer.byteLength(value, 'utf8') <= max,
      },
    });
}

/** Trims strings (and optionally lowercases them) before validation. */
export const trimValue =
  (lowercase = false) =>
  ({ value }: { value: unknown }) =>
    typeof value === 'string' ? (lowercase ? value.trim().toLowerCase() : value.trim()) : value;
