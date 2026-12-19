/** Chunks a PNG keeps for the relay, which refuses every other ancillary
 * chunk as metadata (buzz-media `validate_png_metadata_free`). Firefox adds
 * an ICC profile to a photo's PNG. */
const KEPT_CHUNKS = new Set([
  "IHDR",
  "PLTE",
  "IDAT",
  "IEND",
  "tRNS",
  "gAMA",
  "cHRM",
  "sRGB",
  "sBIT",
  "bKGD",
]);

/** `png` with only the chunks the relay accepts; each chunk's CRC covers only
 * itself, so the rest stay valid. */
export function metadataFreePng(png: Uint8Array): Uint8Array {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const parts = [png.subarray(0, 8)];
  for (let at = 8; at + 12 <= png.length; ) {
    const length = view.getUint32(at);
    const end = at + 12 + length;
    if (end > png.length) break;
    const type = String.fromCharCode(...png.subarray(at + 4, at + 8));
    if (KEPT_CHUNKS.has(type)) parts.push(png.subarray(at, end));
    at = end;
    if (type === "IEND") break;
  }
  const out = new Uint8Array(
    parts.reduce((size, part) => size + part.length, 0),
  );
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/** `jpeg` without the segments the relay refuses as metadata (buzz-media
 * `validate_jpeg_metadata_free`): application segments other than a
 * canonical JFIF or Adobe header, and comments. Browsers add an ICC profile. */
export function metadataFreeJpeg(jpeg: Uint8Array): Uint8Array {
  const parts = [jpeg.subarray(0, 2)];
  let at = 2;
  while (at + 4 <= jpeg.length && jpeg[at] === 0xff) {
    const marker = jpeg[at + 1] ?? 0;
    const length = ((jpeg[at + 2] ?? 0) << 8) | (jpeg[at + 3] ?? 0);
    const end = at + 2 + length;
    if (end > jpeg.length) break;
    const payload = jpeg.subarray(at + 4, end);
    const jfif =
      marker === 0xe0 &&
      payload.length >= 14 &&
      String.fromCharCode(...payload.subarray(0, 5)) === "JFIF\0" &&
      payload.length === 14 + 3 * (payload[12] ?? 0) * (payload[13] ?? 0);
    const adobe =
      marker === 0xee &&
      payload.length === 12 &&
      String.fromCharCode(...payload.subarray(0, 5)) === "Adobe";
    const metadata = (marker >= 0xe0 && marker <= 0xef) || marker === 0xfe;
    if (!metadata || jfif || adobe) parts.push(jpeg.subarray(at, end));
    at = end;
    // The scan's entropy-coded data runs to the end; copy it whole.
    if (marker === 0xda) {
      parts.push(jpeg.subarray(at));
      break;
    }
  }
  const out = new Uint8Array(
    parts.reduce((size, part) => size + part.length, 0),
  );
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/** The longest side of the picture a snapshot stores: wider than any large
 * card draws it. Small cards show the relay's own thumbnail of it. */
const MAX_SIDE = 800;

/** `image`, scaled down to `MAX_SIDE`, as a file the relay takes: a JPEG,
 * or a PNG when the source may be transparent, stripped of metadata. */
export async function relayPicture(image: Blob): Promise<File | null> {
  const bitmap = await createImageBitmap(image).catch(() => null);
  if (!bitmap) return null;
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const opaque = image.type === "image/jpeg";
  const type = opaque ? "image/jpeg" : "image/png";
  const encoded = await new Promise<Blob | null>((done) =>
    canvas.toBlob(done, type, 0.85),
  );
  if (!encoded) return null;
  const bytes = new Uint8Array(await encoded.arrayBuffer());
  const clean = opaque ? metadataFreeJpeg(bytes) : metadataFreePng(bytes);
  return new File(
    [clean as BlobPart],
    `link-preview.${opaque ? "jpg" : "png"}`,
    {
      type,
    },
  );
}
