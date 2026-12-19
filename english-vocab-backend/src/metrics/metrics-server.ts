import { createServer, Server } from 'http';
import { Registry } from 'prom-client';

/**
 * A tiny HTTP server for Prometheus: GET /metrics returns the registry, anything else 404.
 * Separate from the API port on purpose: the tunnel forwards the API port to the internet, and the
 * metrics must only be reachable from inside the Docker network.
 */
export function startMetricsServer(registry: Registry, port: number, host = '0.0.0.0'): Promise<Server> {
  const server = createServer((req, res) => {
    if (req.method !== 'GET' || (req.url ?? '').split('?')[0] !== '/metrics') {
      res.writeHead(404).end();
      return;
    }
    registry
      .metrics()
      .then((body) => {
        res.writeHead(200, { 'Content-Type': registry.contentType });
        res.end(body);
      })
      .catch((error: unknown) => {
        res.writeHead(500).end(String(error));
      });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve(server);
    });
  });
}
