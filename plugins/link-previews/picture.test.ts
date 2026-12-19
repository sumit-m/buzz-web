import { describe, expect, it } from "vitest";
import { metadataFreeJpeg, metadataFreePng } from "./picture";

const chunk = (type: string, data: number[] = []) => {
  const out = new Uint8Array(12 + data.length);
  new DataView(out.buffer).setUint32(0, data.length);
  out.set(
    [...type].map((c) => c.charCodeAt(0)),
    4,
  );
  out.set(data, 8);
  return [...out];
};
const types = (png: Uint8Array) => {
  const found: string[] = [];
  for (let at = 8; at < png.length; ) {
    const length = new DataView(png.buffer).getUint32(at);
    found.push(String.fromCharCode(...png.subarray(at + 4, at + 8)));
    at += 12 + length;
  }
  return found;
};

describe("thumbnail PNG", () => {
  it("keeps only the chunks the relay accepts", () => {
    const png = new Uint8Array([
      137,
      80,
      78,
      71,
      13,
      10,
      26,
      10,
      ...chunk("IHDR", Array(13).fill(0)),
      ...chunk("iCCP", [1, 2, 3]),
      ...chunk("pHYs", Array(9).fill(0)),
      ...chunk("sRGB", [0]),
      ...chunk("IDAT", [9, 9]),
      ...chunk("tEXt", [65]),
      ...chunk("IEND"),
    ]);
    expect(types(metadataFreePng(png))).toEqual([
      "IHDR",
      "sRGB",
      "IDAT",
      "IEND",
    ]);
  });
});

describe("thumbnail JPEG", () => {
  it("drops the profile and comment segments the relay refuses", () => {
    const segment = (marker: number, data: number[]) => [
      0xff,
      marker,
      0,
      data.length + 2,
      ...data,
    ];
    const jfif = [74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0];
    const jpeg = new Uint8Array([
      0xff,
      0xd8,
      ...segment(0xe0, jfif),
      ...segment(0xe2, [73, 67, 67]),
      ...segment(0xfe, [104, 105]),
      ...segment(0xdb, [0, 1]),
      ...segment(0xda, [1, 2]),
      7,
      7,
      0xff,
      0x00,
      7,
      0xff,
      0xd9,
    ]);
    const markers: number[] = [];
    const out = metadataFreeJpeg(jpeg);
    for (let at = 2; out[at] === 0xff && out[at + 1] !== 0xd9; ) {
      markers.push(out[at + 1] ?? 0);
      if (out[at + 1] === 0xda) break;
      at += 2 + (((out[at + 2] ?? 0) << 8) | (out[at + 3] ?? 0));
    }
    expect(markers).toEqual([0xe0, 0xdb, 0xda]);
    expect([...out.subarray(-7)]).toEqual([7, 7, 0xff, 0x00, 7, 0xff, 0xd9]);
  });
});
