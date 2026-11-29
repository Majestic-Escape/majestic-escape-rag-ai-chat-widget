// Listing photos are DigitalOcean Spaces objects with WebP display sizes rendered at upload (server.me
// services/storage.js). The site shows them through user.website/src/lib/spaces-image.js; this is the same
// naming, checked against the same vectors (npm run verify:card-images), so a 288 px result card loads a
// ~20-55 KB variant instead of the multi-MB original upload.
//
//   master   https://<bucket>.<region>.digitaloceanspaces.com/<key>
//   variant  https://<bucket>.<region>.cdn.digitaloceanspaces.com/<key>/v1/w<width>.webp

export const VARIANT_SET = "v1";
export const VARIANT_WIDTHS = [160, 320, 640, 960, 1280, 1600, 1920, 2560, 3840];

const HOST_RE = /^([a-z0-9][a-z0-9-]*)\.([a-z0-9]+)(\.cdn)?\.digitaloceanspaces\.com$/i;
const VARIANT_PATH_RE = /^(.+)\/v[0-9]+\/w[0-9]{2,4}\.(?:webp|avif)$/;

function parse(src: unknown): { bucket: string; region: string; path: string } | null {
  if (typeof src !== "string" || !src.startsWith("https://")) return null;
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return null;
  }
  const host = url.hostname.match(HOST_RE);
  if (!host || url.search || url.hash) return null;
  const path = url.pathname.slice(1);
  if (!path || path.endsWith("/") || path.includes("//")) return null;
  return { bucket: host[1], region: host[2], path: path.replace(VARIANT_PATH_RE, "$1") };
}

/** CDN URL of the WebP variant for a display width, or null when `src` is not a Spaces object. */
export function variantUrl(src: unknown, width: number): string | null {
  const p = parse(src);
  if (!p) return null;
  const w = VARIANT_WIDTHS.find((v) => v >= (Number(width) || 0)) ?? VARIANT_WIDTHS[VARIANT_WIDTHS.length - 1];
  return `https://${p.bucket}.${p.region}.cdn.digitaloceanspaces.com/${p.path}/${VARIANT_SET}/w${w}.webp`;
}

/** src + 1x / 2x srcset for an <img> rendered `width` CSS px wide; anything not on Spaces passes through. */
export function cardImage(src: string, width: number): { src: string; srcSet?: string } {
  const one = variantUrl(src, width);
  if (!one) return { src };
  const two = variantUrl(src, width * 2);
  return { src: one, srcSet: two && two !== one ? `${one} 1x, ${two} 2x` : undefined };
}
