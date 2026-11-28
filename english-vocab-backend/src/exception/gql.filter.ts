import { ArgumentsHost, Catch, HttpException } from '@nestjs/common';
import { GqlExceptionFilter } from '@nestjs/graphql';
import { GraphQLError } from 'graphql';
import { Response } from 'express';

@Catch(HttpException)
export class HttpGqlExceptionFilter implements GqlExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    const response = exception.getResponse();
    const status = exception.getStatus();

    // REST controllers (e.g. the scraper) need a real HTTP response; returning a
    // GraphQLError there would leave the request hanging.
    if (host.getType() === 'http') {
      const res = host.switchToHttp().getResponse<Response>();
      res.status(status).json(typeof response === 'string' ? { statusCode: status, message: response } : response);
      return;
    }

    return new GraphQLError(exception.message, {
      extensions: {
        code: this.mapStatusToCode(status),
        status,
        errors: response,
      },
    });
  }

  private mapStatusToCode(status: number): string {
    switch (status) {
      case 400:
        return 'BAD_REQUEST';
      case 401:
        return 'UNAUTHORIZED';
      case 403:
        return 'FORBIDDEN';
      case 404:
        return 'NOT_FOUND';
      case 409:
        return 'CONFLICT';
      case 429:
        return 'TOO_MANY_REQUESTS';
      default:
        return 'INTERNAL_SERVER_ERROR';
    }
  }
}
