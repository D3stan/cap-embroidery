// Cloudflare Web Analytics: cookieless, aggregate page views only. Prod host + token only.
export const ANALYTICS_HOST = 'cap.0xpuddu.com';

export function initAnalytics(token: string | undefined, hostname: string, doc: Document): boolean {
  if (!token || hostname !== ANALYTICS_HOST) return false;
  const s = doc.createElement('script');
  s.defer = true;
  s.src = 'https://static.cloudflareinsights.com/beacon.min.js';
  s.setAttribute('data-cf-beacon', JSON.stringify({ token }));
  doc.head.appendChild(s);
  return true;
}

if (typeof document !== 'undefined') {
  initAnalytics(import.meta.env.VITE_CF_BEACON_TOKEN, location.hostname, document);
}
