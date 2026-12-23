import { expect, test } from "@playwright/test";
import { privateEmail } from "../scripts/private-contact";
import { loadSite } from "../src/lib/content";

const { email } = loadSite();

test("private PDFs use the site email unless overridden for this run", () => {
  const override = "cv+personal@example.org";
  expect(privateEmail([], email)).toBe(email);
  expect(privateEmail(["--email", override], email)).toBe(override);
  expect(privateEmail([`--email=${override}`], email)).toBe(override);
  expect(privateEmail([], email)).toBe(email);
});

test("private PDFs reject invalid, missing, duplicate and unexpected email arguments", () => {
  for (const args of [
    ["--email"], ["--email", ""], ["--email", "invalid"],
    ["--email", "a@example.org", "--email", "b@example.org"],
    ["--email", "a@example.org?subject=test"], ["--mail", "a@example.org"]
  ]) {
    expect(() => privateEmail(args, email)).toThrow();
  }
});
