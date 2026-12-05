// Listing photos are DigitalOcean Spaces objects with WebP display sizes rendered at upload (server.me
// services/storage.js). The site shows them through user.website/src/lib/spaces-image.js; this is the same
// naming, checked against the same vectors (npm run verify:card-images), so a 288 px result card loads a
// ~20-55 KB variant instead of the multi-MB original upload.
//
//   master   https://<bucket>.<region>.digitaloceanspaces.com/<key>
//   variant  https://<bucket>.<region>.cdn.digitaloceanspaces.com/<key>/v1/w<width>.webp

export const VARIANT_SET = "v1";
export const VARIANT_WIDTHS = [160, 320, 640, 960, 1280, 1600, 1920, 2560, 3840];
// 2026-12: the bucket moved to Cloudflare R2 behind MEDIA_HOST (masters and variants on one host). Links on
// our Space keep working and are served from MEDIA_HOST too; any other Space stays where it is.
export const MEDIA_HOST = "media.majesticescape.in";
const OUR_SPACE = "majestic-escape-host-properties.blr1";

const HOST_RE = /^([a-z0-9][a-z0-9-]*)\.([a-z0-9]+)(\.cdn)?\.digitaloceanspaces\.com$/i;
const VARIANT_PATH_RE = /^(.+)\/v[0-9]+\/w[0-9]{2,4}\.(?:webp|avif)$/;

function parse(src: unknown): { cdnHost: string; path: string } | null {
  if (typeof src !== "string" || !src.startsWith("https://")) return null;
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return null;
  }
  const media = url.hostname.toLowerCase() === MEDIA_HOST && !url.port && !url.username && !url.password;
  const host = media ? null : url.hostname.match(HOST_RE);
  if ((!media && !host) || url.search || url.hash) return null;
  const path = url.pathname.slice(1);
  if (!path || path.endsWith("/") || path.includes("//")) return null;
  const master = path.replace(VARIANT_PATH_RE, "$1");
  if (media || (host && `${host[1]}.${host[2]}`.toLowerCase() === OUR_SPACE)) return { cdnHost: MEDIA_HOST, path: master };
  return { cdnHost: `${host![1]}.${host![2]}.cdn.digitaloceanspaces.com`, path: master };
}

/** CDN URL of the WebP variant for a display width, or null when `src` is not one of our stored photos. */
export function variantUrl(src: unknown, width: number): string | null {
  const p = parse(src);
  if (!p) return null;
  const w = VARIANT_WIDTHS.find((v) => v >= (Number(width) || 0)) ?? VARIANT_WIDTHS[VARIANT_WIDTHS.length - 1];
  return `https://${p.cdnHost}/${p.path}/${VARIANT_SET}/w${w}.webp`;
}

/** src + 1x / 2x srcset for an <img> rendered `width` CSS px wide; anything not on Spaces passes through. */
export function cardImage(src: string, width: number): { src: string; srcSet?: string } {
  const one = variantUrl(src, width);
  if (!one) return { src };
  const two = variantUrl(src, width * 2);
  return { src: one, srcSet: two && two !== one ? `${one} 1x, ${two} 2x` : undefined };
}
