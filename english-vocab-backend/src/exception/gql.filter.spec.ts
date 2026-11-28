import { ArgumentsHost, ForbiddenException, HttpException, HttpStatus } from '@nestjs/common';
import { GraphQLError } from 'graphql';
import { HttpGqlExceptionFilter } from './gql.filter';

describe('HttpGqlExceptionFilter', () => {
  const filter = new HttpGqlExceptionFilter();

  it('sends a JSON HTTP response for REST requests', () => {
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    const host = {
      getType: () => 'http',
      switchToHttp: () => ({ getResponse: () => res }),
    } as unknown as ArgumentsHost;

    const result = filter.catch(new ForbiddenException('nope'), host);

    expect(result).toBeUndefined();
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ message: 'nope' }));
  });

  it('returns a GraphQLError with the mapped code for GraphQL requests', () => {
    const host = { getType: () => 'graphql' } as unknown as ArgumentsHost;

    const result = filter.catch(new HttpException('slow down', HttpStatus.TOO_MANY_REQUESTS), host);

    expect(result).toBeInstanceOf(GraphQLError);
    expect(result!.extensions.code).toBe('TOO_MANY_REQUESTS');
  });
});
