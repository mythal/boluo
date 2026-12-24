const THUMBNAIL_HEIGHT = {
  small: 256,
  large: 640,
} as const;

type ThumbnailSize = keyof typeof THUMBNAIL_HEIGHT;

const THUMBNAIL_TYPE = 'image/webp';
const THUMBNAIL_QUALITY = 80;
const CACHE_CONTROL = `public, max-age=${30 * 24 * 60 * 60}, immutable`;

const PATH_PATTERN =
  /^\/(small|large)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

interface ThumbnailTarget {
  size: ThumbnailSize;
  mediaId: string;
}

function parseTarget(pathname: string): ThumbnailTarget | null {
  const match = PATH_PATTERN.exec(pathname);
  if (match == null) return null;
  return { size: match[1] as ThumbnailSize, mediaId: match[2]! };
}

function uncachedResponse(status: number, headers?: Record<string, string>): Response {
  return new Response(null, {
    status,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store',
      ...headers,
    },
  });
}

function thumbnailResponse(body: BodyInit): Response {
  return new Response(body, {
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': CACHE_CONTROL,
      'Content-Type': THUMBNAIL_TYPE,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

async function generateThumbnail(
  env: Env,
  source: R2ObjectBody,
  size: ThumbnailSize,
): Promise<ArrayBuffer> {
  const result = await env.IMAGES.input(source.body)
    .transform({ height: THUMBNAIL_HEIGHT[size], fit: 'scale-down' })
    .output({ format: THUMBNAIL_TYPE, quality: THUMBNAIL_QUALITY, anim: false });
  return result.response().arrayBuffer();
}

async function loadThumbnail(
  { size, mediaId }: ThumbnailTarget,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  const key = `${size}/${mediaId}`;
  const stored = await env.THUMBNAILS.get(key);
  if (stored != null) return thumbnailResponse(stored.body);

  const source = await env.MEDIA.get(mediaId);
  if (source == null) return uncachedResponse(404);

  const thumbnail = await generateThumbnail(env, source, size);
  ctx.waitUntil(
    env.THUMBNAILS.put(key, thumbnail, { httpMetadata: { contentType: THUMBNAIL_TYPE } }),
  );
  return thumbnailResponse(thumbnail);
}

async function serveThumbnail(
  cacheKey: Request,
  target: ThumbnailTarget,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  const cached = await caches.default.match(cacheKey);
  if (cached != null) return cached;
  const response = await loadThumbnail(target, env, ctx);
  if (response.ok) ctx.waitUntil(caches.default.put(cacheKey, response.clone()));
  return response;
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return uncachedResponse(405, { Allow: 'GET, HEAD' });
    }
    const url = new URL(request.url);
    const target = parseTarget(url.pathname);
    if (target == null) return uncachedResponse(404);

    let response: Response;
    try {
      response = await serveThumbnail(new Request(url.origin + url.pathname), target, env, ctx);
    } catch (error) {
      console.warn('Failed to serve a thumbnail, redirecting to the original', {
        ...target,
        error: String(error),
      });
      response = uncachedResponse(302, { Location: `${env.MEDIA_URL}/${target.mediaId}` });
    }
    return request.method === 'HEAD' ? new Response(null, response) : response;
  },
} satisfies ExportedHandler<Env>;
