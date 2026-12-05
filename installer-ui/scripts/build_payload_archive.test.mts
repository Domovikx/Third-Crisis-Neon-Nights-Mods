import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";

import { archiveName, buildPayloadArchive, parseSolidListing } from "./build_payload_archive.mts";
import { find7z } from "./build_payload.mts";

function fakePayload(root: string): void {
  mkdirSync(join(root, "mods/NeonTranslatorDX/fonts"), { recursive: true });
  writeFileSync(join(root, "payload.json"), '{"version":"2026.12.05"}\n');
  writeFileSync(join(root, "dwmapi.dll"), "loader");
  writeFileSync(join(root, "mods/NeonTranslatorDX/NeonTranslatorDX.dll"), "runtime");
  writeFileSync(join(root, "mods/NeonTranslatorDX/fonts/a.ttf"), "font");
}

test("solid payload archive: максимальное сжатие, sha256 и распаковка на месте", () => {
  const sevenZip = find7z();
  assert.ok(sevenZip, "нужен 7-Zip");

  const work = mkdtempSync(join(tmpdir(), "ntdx-payload-archive-"));
  try {
    const payload = join(work, "payload");
    fakePayload(payload);
    const out = join(work, "dist");
    const report = buildPayloadArchive({
      version: "2026.12.05",
      payload,
      out,
      help: false,
    });

    assert.equal(report.archive, join(out, archiveName("2026.12.05")));
    assert.equal(report.files, 4);
    assert.equal(report.solid, true, "архив должен быть solid");
    assert.ok(report.archiveBytes > 0);

    const sha = createHash("sha256").update(readFileSync(report.archive)).digest("hex");
    assert.equal(report.sha256, sha);
    assert.equal(readFileSync(report.sha256Path, "utf8"), `${sha}  payload-2026.12.05.7z\n`);

    const listing = spawnSync(sevenZip!, ["l", "-slt", report.archive], { encoding: "utf8" });
    assert.equal(listing.status, 0);
    assert.equal(parseSolidListing(listing.stdout), true);

    // Архив без корневой папки: менеджер распаковывает его прямо в кэш.
    const unpacked = join(work, "unpacked");
    const unpack = spawnSync(sevenZip!, ["x", report.archive, `-o${unpacked}`, "-y"], {
      encoding: "utf8",
    });
    assert.equal(unpack.status, 0, unpack.stderr);
    assert.ok(existsSync(join(unpacked, "dwmapi.dll")));
    assert.ok(existsSync(join(unpacked, "mods/NeonTranslatorDX/NeonTranslatorDX.dll")));
    assert.ok(!existsSync(join(unpacked, "payload")), "корневой папки payload быть не должно");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});
