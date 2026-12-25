import { Readable } from "node:stream";
import type { IncomingMessage } from "node:http";
import { expect, test } from "vitest";
import { cancelUpload, takeUpload, uploadedBytes, wholeBody } from "./uploads";

const request = (body: Readable) =>
  Object.assign(body, { headers: {} }) as unknown as IncomingMessage;

test("an upload is counted while it is used, and cancelled mid-way or early", async () => {
  const body = new Readable({ read() {} });
  const taken = takeUpload("job", request(body), 100, wholeBody);
  body.push("12345");
  await expect.poll(() => uploadedBytes("job")).toBe(5);
  cancelUpload("job");
  await expect(taken).rejects.toMatchObject({ status: 499 });
  expect(uploadedBytes("job")).toBeNull();

  cancelUpload("early");
  const late = () =>
    takeUpload(
      "early",
      request(Readable.from([Buffer.from("x")])),
      100,
      wholeBody,
    );
  await expect(late()).rejects.toMatchObject({ status: 499 });
  expect((await late()).toString()).toBe("x");
});

test("an upload past the limit is refused", async () => {
  await expect(
    takeUpload(
      "big",
      request(Readable.from([Buffer.from("123"), Buffer.from("456")])),
      5,
      wholeBody,
    ),
  ).rejects.toMatchObject({ status: 413 });
});
