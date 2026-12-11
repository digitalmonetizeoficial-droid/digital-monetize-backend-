const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

export function parseCorsAllowedOrigins(value: string | undefined): string[] {
  if (!value) return [];

  const origins = new Set<string>();

  value.split(',').forEach((item, index) => {
    const candidate = item.trim().replace(/\/+$/, '');
    if (!candidate) return;

    let url: URL;
    try {
      url = new URL(candidate);
    } catch {
      throw new Error(
        `Invalid origin at position ${index + 1} in CORS_ALLOWED_ORIGINS; expected an HTTP(S) origin.`,
      );
    }

    const isHttp = url.protocol === 'http:';
    const isHttps = url.protocol === 'https:';
    const isLocalHost = LOCAL_HOSTNAMES.has(url.hostname);

    if (
      (!isHttp && !isHttps) ||
      !/^https?:\/\/[^/?#\\@\s]+$/i.test(candidate) ||
      candidate.includes('*') ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash ||
      (isHttp && !isLocalHost)
    ) {
      throw new Error(
        `Invalid origin at position ${index + 1} in CORS_ALLOWED_ORIGINS; expected an HTTPS origin or local HTTP origin without a path.`,
      );
    }

    origins.add(url.origin);
  });

  return [...origins];
}
