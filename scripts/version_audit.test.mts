/**
 * Тесты аудита версий: нормализация semver-даты и проверка НЕстрогих мест
 * (лендинг, README) при `--expect` — 2026-12-03 они молча отставали.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { expectProblems, normalize, problems, type VersionSource } from "./version_audit.mts";

const src = (file: string, value: string | null, strict: boolean): VersionSource => ({
  where: file,
  file,
  value,
  strict,
  note: "",
});

test("normalize: день без ведущего нуля равен дате с нулём", () => {
  assert.equal(normalize("2026.12.4"), normalize("2026.12.04"));
  assert.equal(normalize("2026.12.04"), "2026.12.4");
});

test("problems: строгие места должны совпадать, пустое — проблема", () => {
  const ok = problems([
    src("package.json", "2026.12.4", true),
    src("tauri.conf.json", "2026.12.04", true),
    src("Cargo.toml", "2026.12.4", true),
  ]);
  assert.deepEqual(ok, []);
  const bad = problems([
    src("package.json", "2026.12.4", true),
    src("Cargo.toml", "2026.12.5", true),
  ]);
  assert.equal(bad.length, 1);
  assert.match(bad[0], /Cargo\.toml/);
  assert.equal(problems([src("README.md", null, false)]).length, 1);
});

test("expectProblems: лендинг и README тоже сверяются", () => {
  const sources = [
    src("installer-ui/package.json", "2026.12.4", true),
    src("scripts/site_data.mts", "2026.12.02", false),
    src("README.md", "2026.12.01", false),
  ];
  const issues = expectProblems(sources, "2026.12.04");
  assert.equal(issues.length, 2, issues.join("; "));
  assert.ok(issues.some((i) => i.includes("site_data.mts")));
  assert.ok(issues.some((i) => i.includes("README.md")));
  assert.deepEqual(
    expectProblems([src("scripts/site_data.mts", "2026.12.04", false)], "2026.12.4"),
    [],
  );
});
