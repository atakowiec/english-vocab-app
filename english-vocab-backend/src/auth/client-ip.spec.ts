import { clientIpTracker } from './client-ip';

describe('clientIpTracker', () => {
  const request = (headers: Record<string, string>, ip = '172.18.0.4') => ({ headers, ip });

  it('uses the Cloudflare visitor address when Cloudflare is trusted', async () => {
    const track = clientIpTracker(true);
    await expect(track(request({ 'cf-connecting-ip': '203.0.113.7' }))).resolves.toBe('203.0.113.7');
    // No header (e.g. a request from inside the server): the connection address.
    await expect(track(request({}))).resolves.toBe('172.18.0.4');
  });

  it('ignores the header otherwise, so it cannot be faked', async () => {
    const track = clientIpTracker(false);
    await expect(track(request({ 'cf-connecting-ip': '203.0.113.7' }))).resolves.toBe('172.18.0.4');
  });
});
