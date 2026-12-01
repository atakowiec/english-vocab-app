import { Request } from 'express';

export const CLOUDFLARE_IP_HEADER = 'cf-connecting-ip';

/**
 * The key rate limits are counted per. Behind Cloudflare Tunnel every request reaches the app
 * from the tunnel container, so req.ip is the same for everyone and all users would share one
 * limit (a stranger could lock the owner out of logging in). Cloudflare puts the visitor's
 * address in CF-Connecting-IP; it is only trusted when the app is reachable through Cloudflare
 * alone (TRUST_CLOUDFLARE_IP), since anyone else could set the header.
 */
export function clientIpTracker(trustCloudflare: boolean) {
  return (req: Record<string, any>): Promise<string> => {
    const request = req as Request;
    if (trustCloudflare) {
      const forwarded = request.headers?.[CLOUDFLARE_IP_HEADER];
      const ip = Array.isArray(forwarded) ? forwarded[0] : forwarded;
      if (ip) return Promise.resolve(ip.trim());
    }
    return Promise.resolve(request.ip ?? 'unknown');
  };
}
