import { buildSchema, parse, validate } from 'graphql';
import { maxRootFields } from './graphql-limits';

const schema = buildSchema(`
  type Word { id: Int }
  type Query { hello: String, word: Word }
`);

function errors(query: string, max = 3) {
  return validate(schema, parse(query), [maxRootFields(max)]).map((error) => error.message);
}

describe('maxRootFields', () => {
  it('accepts operations within the limit', () => {
    expect(errors('{ hello word { id } }')).toEqual([]);
  });

  it('counts aliases of the same field', () => {
    expect(errors('{ a: hello b: hello c: hello d: hello }')).toEqual([
      'Too many fields in one request: 4 (at most 3)',
    ]);
  });

  it('counts fields hidden in inline fragments and fragment spreads', () => {
    expect(errors('{ hello ... on Query { a: hello b: hello } }')).toHaveLength(0);
    expect(errors('{ ...F ...F } fragment F on Query { a: hello b: hello }')).toEqual([
      'Too many fields in one request: 4 (at most 3)',
    ]);
  });

  it('only limits the top level, not nested selections', () => {
    expect(errors('{ word { a: id b: id c: id d: id } }')).toEqual([]);
  });
});
