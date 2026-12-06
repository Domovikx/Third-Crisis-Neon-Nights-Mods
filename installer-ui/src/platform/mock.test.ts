import { describe, expect, it } from "vitest";

import { createMockPlatform } from "./mock";

describe("mock-платформа", () => {
  it("ensurePayload качает пакет с прогрессом и делает его доступным", async () => {
    const platform = createMockPlatform({ payloadExists: false });
    const events: string[] = [];
    platform.onPayloadProgress((progress) => events.push(progress.phase));

    expect((await platform.payloadStatus()).exists).toBe(false);
    const after = await platform.ensurePayload();
    expect(after.exists).toBe(true);
    expect(events[0]).toBe("download");
    expect(events.at(-1)).toBe("extract");
  });

  it("createShortcut возвращает путь к .lnk на рабочем столе", async () => {
    const platform = createMockPlatform();
    await expect(platform.createShortcut()).resolves.toMatch(/Desktop.*\.lnk$/);
  });

  it("shortcutStatus: ярлык есть только когда он создан", async () => {
    await expect(createMockPlatform().shortcutStatus()).resolves.toBeNull();
    await expect(createMockPlatform({ shortcut: true }).shortcutStatus()).resolves.toMatch(
      /Desktop.*\.lnk$/,
    );
  });
});
