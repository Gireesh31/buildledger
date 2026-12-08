/**
 * Guards against what once made every page slow. Each of these looked harmless and kept a phone's processor busy
 * or sent needless requests; see SvgMotion, KeepFresh and mobile/src/data.ts for what to use instead.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { formatDate, formatMonth } from "@/lib/format";

const files = (dir: string) =>
  (readdirSync(dir, { recursive: true }) as string[])
    .filter((f) => /\.(ts|tsx)$/.test(f) && !f.includes("node_modules"))
    .map((f) => ({ name: `${dir}/${f.replaceAll("\\", "/")}`, text: readFileSync(`${dir}/${f}`, "utf8") }));
const website = files("src");
const app = [...files("mobile/src"), ...files("mobile/app")];
const using = (list: typeof website, pattern: RegExp, except = "") => list.filter((f) => f.name !== except && pattern.test(f.text)).map((f) => f.name);

test("drawings only move through SvgMotion, which keeps them still on phones and off screen", () => {
  assert.deepEqual(using(website, /<animate(Transform|Motion)?[\s>]/, "src/components/ui/SvgMotion.tsx"), []);
});

test("nothing animates every property (it makes the whole page re-measure on each frame)", () => {
  assert.deepEqual(using(website, /\btransition-all\b/), []);
});

test("project pages read through page-cache, so they can be prepared before a tap, and check they're fresh", () => {
  const pages = website.filter((f) => /^src\/app\/projects\/\[projectId\]\/.*page\.tsx$/.test(f.name));
  assert.ok(pages.length >= 10);
  for (const page of pages) {
    assert.match(page.text, /<KeepFresh /, page.name);
    assert.doesNotMatch(page.text, /server\/(record-store|attachment-store|session)"/, page.name);
  }
});

test("the app's project screens share one saved copy instead of each loading the entries", () => {
  assert.deepEqual(using(app.filter((f) => f.name.startsWith("mobile/app/")), /\bloadRecords\(/), []);
});

test("dates still read the same", () => {
  assert.equal(formatDate("2026-12-08"), "8 Dec 2026");
  assert.equal(formatMonth("2026-12"), "Dec 2026");
  assert.equal(formatDate(undefined), "—");
  assert.equal(formatDate("not a date"), "not a date");
});
