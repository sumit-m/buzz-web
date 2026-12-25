import { expect, test } from "vitest";
import { uploadMessage } from "./upload-message";

test("an upload's message names a few files and counts more", () => {
  const files = (...names: string[]) =>
    names.map((name) => ({
      name: name.replace("*", ""),
      replaces: name.endsWith("*"),
    }));
  expect(uploadMessage(files("fox.jpg"))).toBe("Add fox.jpg");
  expect(uploadMessage(files("hours.html*"))).toBe("Update hours.html");
  expect(uploadMessage(files("fox.jpg", "menu.pdf", "hours.html*"))).toBe(
    "Add fox.jpg and menu.pdf, update hours.html",
  );
  expect(uploadMessage(files("a", "b", "c", "d*"))).toBe(
    "Add 3 files, update d",
  );
});
