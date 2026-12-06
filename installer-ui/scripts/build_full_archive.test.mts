/**
 * Тесты единого пакета: раскладка ручной установки, `payload.json` в корне,
 * гейт DLL против эталона и проверка версии. Реальная упаковка с менеджером —
 * в `manual_e2e.mts` (нужен 7-Zip и собранный payload).
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import {
  buildFullArchive,
  expectedEntries,
  fomodInfo,
  fomodModule,
  forbiddenEntries,
  fullArchiveName,
  installReadme,
  parseArgs,
  parseSolidListing,
} from "./build_full_archive.mts";
import { find7z } from "./build_payload.mts";

function fakePayload(root: string, version: string, dll = "runtime"): void {
  mkdirSync(join(root, "mods/NeonTranslatorDX/fonts"), { recursive: true });
  writeFileSync(
    join(root, "payload.json"),
    `${JSON.stringify({ version, langs: ["en", "ru"] }, null, 2)}\n`,
  );
  writeFileSync(join(root, "dwmapi.dll"), "loader");
  writeFileSync(join(root, "mods/NeonTranslatorDX/NeonTranslatorDX.dll"), dll);
  writeFileSync(join(root, "mods/NeonTranslatorDX/patch_ru.dat"), "{}");
  writeFileSync(join(root, "mods/NeonTranslatorDX/fonts/a.ttf"), "font");
}

function sha(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

test("единый пакет: раскладка ручной установки + payload.json, solid, sha256", () => {
  const sevenZip = find7z();
  assert.ok(sevenZip, "нужен 7-Zip");

  const work = mkdtempSync(join(tmpdir(), "ntdx-full-"));
  try {
    const payload = join(work, "payload");
    fakePayload(payload, "2026.12.06");
    const dll = join(work, "NeonTranslatorDX.dll");
    writeFileSync(dll, "runtime");
    const out = join(work, "dist");

    const report = buildFullArchive({
      version: "2026.12.06",
      payload,
      out,
      dll,
      reuse: true,
      help: false,
    });

    assert.equal(report.archive, join(out, fullArchiveName("2026.12.06")));
    assert.equal(report.archive, join(out, "NeonTranslatorDX-Full-v2026.12.06.7z"));
    assert.equal(report.solid, true, "архив должен быть solid");
    assert.equal(report.dllSha256, sha(dll));
    assert.ok(report.archiveBytes > 0);

    const unpackedSha = createHash("sha256").update(readFileSync(report.archive)).digest("hex");
    assert.equal(report.sha256, unpackedSha);
    assert.equal(
      readFileSync(report.sha256Path, "utf8"),
      `${unpackedSha}  NeonTranslatorDX-Full-v2026.12.06.7z\n`,
    );

    // Архив без корневой папки: и менеджер, и ручная распаковка берут корень.
    const unpacked = join(work, "unpacked");
    const unpack = spawnSync(sevenZip!, ["x", report.archive, `-o${unpacked}`, "-y"], {
      encoding: "utf8",
    });
    assert.equal(unpack.status, 0, unpack.stderr);
    for (const rel of [
      "payload.json",
      "README-INSTALL.md",
      "dwmapi.dll",
      "fomod/info.xml",
      "fomod/ModuleConfig.xml",
      "mods/NeonTranslatorDX/NeonTranslatorDX.dll",
      "mods/NeonTranslatorDX/active_lang.txt",
      "mods/NeonTranslatorDX/patch_ru.dat",
    ]) {
      assert.ok(existsSync(join(unpacked, ...rel.split("/"))), rel);
    }
    assert.ok(!existsSync(join(unpacked, "payload")), "корневой папки payload быть не должно");
    assert.equal(
      readFileSync(join(unpacked, "README-INSTALL.md"), "utf8").includes("2026.12.06"),
      true,
    );

    const listing = spawnSync(sevenZip!, ["l", "-slt", report.archive], { encoding: "utf8" });
    assert.equal(listing.status, 0);
    assert.equal(parseSolidListing(listing.stdout), true);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("гейт: DLL в архиве обязана совпасть с эталоном", () => {
  const sevenZip = find7z();
  assert.ok(sevenZip, "нужен 7-Zip");
  const work = mkdtempSync(join(tmpdir(), "ntdx-full-gate-"));
  try {
    const payload = join(work, "payload");
    fakePayload(payload, "2026.12.06", "stale-runtime");
    const dll = join(work, "NeonTranslatorDX.dll");
    writeFileSync(dll, "fresh-runtime");
    assert.throws(
      () =>
        buildFullArchive({
          version: "2026.12.06",
          payload,
          out: join(work, "dist"),
          dll,
          reuse: true,
          help: false,
        }),
      /DLL в архиве не совпала с эталоном/,
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("гейт: payload.json в архиве обязан называть ту же версию", () => {
  const sevenZip = find7z();
  assert.ok(sevenZip, "нужен 7-Zip");
  const work = mkdtempSync(join(tmpdir(), "ntdx-full-version-"));
  try {
    const payload = join(work, "payload");
    fakePayload(payload, "2026.12.05");
    const dll = join(work, "NeonTranslatorDX.dll");
    writeFileSync(dll, "runtime");
    assert.throws(
      () =>
        buildFullArchive({
          version: "2026.12.06",
          payload,
          out: join(work, "dist"),
          dll,
          reuse: true,
          help: false,
        }),
      /называет версию/,
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("payload без payload.json не пакуется", () => {
  const work = mkdtempSync(join(tmpdir(), "ntdx-full-noinfo-"));
  try {
    const payload = join(work, "payload");
    fakePayload(payload, "2026.12.06");
    rmSync(join(payload, "payload.json"));
    const dll = join(work, "NeonTranslatorDX.dll");
    writeFileSync(dll, "runtime");
    assert.throws(
      () =>
        buildFullArchive({
          version: "2026.12.06",
          payload,
          out: join(work, "dist"),
          dll,
          reuse: true,
          help: false,
        }),
      /payload\.json/,
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("контракт раскладки: лоадер, payload.json, папка мода, README, fomod", () => {
  const entries = expectedEntries(["ru", "de"]);
  assert.ok(entries.includes("dwmapi.dll"));
  assert.ok(entries.includes("payload.json"));
  assert.ok(entries.includes("mods/NeonTranslatorDX/NeonTranslatorDX.dll"));
  assert.ok(entries.includes("mods/NeonTranslatorDX/patch_ru.dat"));
  assert.ok(entries.includes("mods/NeonTranslatorDX/patch_de.dat"));
  assert.ok(entries.includes("mods/NeonTranslatorDX/active_lang.txt"));
  assert.ok(entries.includes("README-INSTALL.md"));
  assert.ok(entries.includes("fomod/info.xml"));
  assert.ok(entries.includes("fomod/ModuleConfig.xml"));
  assert.equal(forbiddenEntries(entries).length, 0);
});

test("FOMOD и README: те же пути, без исполняемых файлов, версия подставлена", () => {
  const config = fomodModule();
  assert.match(config, /<file source="dwmapi\.dll"\/>/);
  assert.match(
    config,
    /<folder source="mods\/NeonTranslatorDX" destination="mods\/NeonTranslatorDX"\/>/,
  );
  assert.doesNotMatch(config, /\.(exe|cmd|ps1)/i);

  const info = fomodInfo("2026.12.06");
  assert.match(info, /<Version MachineVersion="2026\.12\.06">2026\.12\.06<\/Version>/);
  assert.match(info, /No executable files/);

  const readme = installReadme("2026.12.06");
  assert.match(readme, /2026\.12\.06/);
  assert.doesNotMatch(readme, /\{\{VERSION\}\}/);
  assert.match(readme, /dwmapi\.dll/);
  assert.doesNotMatch(readme, /powershell/i);
});

test("parseArgs: версия, каталог, эталон DLL, reuse", () => {
  const args = parseArgs([
    "--version",
    "1.2.3",
    "--out",
    "tmp/x",
    "--dll",
    "tmp/ref.dll",
    "--reuse",
  ]);
  assert.equal(args.version, "1.2.3");
  assert.ok(args.out.endsWith("tmp\\x") || args.out.endsWith("tmp/x"));
  assert.ok(args.dll.endsWith("ref.dll"));
  assert.equal(args.reuse, true);
});
