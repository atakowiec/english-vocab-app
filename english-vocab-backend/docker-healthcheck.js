// Docker HEALTHCHECK: the container is healthy when the API answers a tiny GraphQL query.
const port = process.env.PORT || 3000;

fetch(`http://127.0.0.1:${port}/graphql`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ query: '{ hello }' }),
  signal: AbortSignal.timeout(4000),
})
  .then((res) => process.exit(res.ok ? 0 : 1))
  .catch(() => process.exit(1));
