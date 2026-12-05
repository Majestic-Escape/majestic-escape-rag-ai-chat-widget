// Result-card photos use the same CDN variant URLs as the site and server.me: checked against a copy of
// the shared vectors (scripts/fixtures/image-variant-vectors.json, from user.website / server.me; keep in
// step). No network. Run with `npm run verify:card-images`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { VARIANT_SET, VARIANT_WIDTHS, cardImage, variantUrl } from "../src/embed/spacesImage";

const vectors = JSON.parse(readFileSync(join(__dirname, "fixtures", "image-variant-vectors.json"), "utf8"));
const canon = (u: string) => {
  const x = new URL(u);
  return `${x.hostname}${decodeURIComponent(x.pathname)}`;
};
let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok - ${name}`);
};

check("variant set and widths match the server", () => {
  assert.equal(VARIANT_SET, vectors.set);
  assert.deepEqual(VARIANT_WIDTHS, vectors.widths);
});
check(`every vector (${vectors.vectors.length} photos) maps to the server's variant URL`, () => {
  for (const v of vectors.vectors) for (const [w, expected] of Object.entries(v.byWidth)) assert.equal(canon(variantUrl(v.src, Number(w))!), canon(expected as string), `${v.src} @ ${w}`);
});
check("other hosts, http, data: and query strings pass through unchanged", () => {
  for (const src of vectors.notOurs) {
    assert.equal(variantUrl(src, 320), null, src);
    assert.deepEqual(cardImage(src, 288), { src });
  }
});
check("a 288 px card asks for w320 at 1x and w640 at 2x, never the master", () => {
  const v = vectors.vectors[0];
  const img = cardImage(v.src, 288);
  assert.match(img.src, /\.cdn\.digitaloceanspaces\.com\/.+\/v1\/w320\.webp$/);
  assert.match(img.srcSet ?? "", /\/v1\/w320\.webp 1x, .+\/v1\/w640\.webp 2x$/);
});
check("a variant URL given back maps to the same family (no /v1/w320.webp/v1/...)", () => {
  const v = vectors.vectors[0];
  const once = variantUrl(v.src, 320)!;
  assert.equal(variantUrl(once, 640), variantUrl(v.src, 640));
});
check("R2 (2026-12): media-host links and our Space's links give media-host variants; others and look-alikes do not", () => {
  const key = "listings/64f1c2a3b4c5d6e7f8a9b0c1/0b1e0c1a-1111-4222-8333-444455556666-Villa-Front.jpg";
  const media = `https://media.majesticescape.in/${key}`;
  for (const src of [media, `https://majestic-escape-host-properties.blr1.digitaloceanspaces.com/${key}`, `https://majestic-escape-host-properties.blr1.cdn.digitaloceanspaces.com/${key}`]) {
    assert.equal(variantUrl(src, 300), `${media}/v1/w320.webp`, src);
  }
  assert.deepEqual(cardImage(media, 288), { src: `${media}/v1/w320.webp`, srcSet: `${media}/v1/w320.webp 1x, ${media}/v1/w640.webp 2x` });
  const other = `https://majesticescape.blr1.cdn.digitaloceanspaces.com/${key}`;
  assert.equal(variantUrl(other, 300), `${other}/v1/w320.webp`, "another Space stays on its own CDN");
  for (const src of [`https://media.majesticescape.in.evil.com/${key}`, `http://media.majesticescape.in/${key}`, `https://media.majesticescape.in:8443/${key}`, `https://u@media.majesticescape.in/${key}`, `https://media.majesticescape.in/${key}?x=1`]) {
    assert.equal(variantUrl(src, 300), null, src);
  }
});
console.log(`${passed} checks passed`);
