/**
 * Связка reducer'а с платформой: все побочные эффекты менеджера здесь.
 * Экраны получают готовые колбэки и состояние, поэтому их можно рендерить
 * в тестах без Tauri.
 */
import { useCallback, useEffect, useReducer, useState } from "react";

import { initialState, localeFromSystem, reduce, startLang } from "@/core/flow";
import { persistLocale, savedLocale, type Locale } from "@/i18n";
import type { InstallerPlatform } from "@/core/types";

/** Tauri отдаёт `Err(String)` строкой; на всякий случай разбираем и Error. */
function errorMessage(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  return String(error);
}

/** Язык интерфейса до ответа Rust: браузерная локаль уже известна сразу. */
function initialLocale(): Locale {
  return savedLocale() ?? localeFromSystem(globalThis.navigator?.language ?? "en");
}

export function useManager(platform: InstallerPlatform) {
  const [state, dispatch] = useReducer(reduce, undefined, () => initialState(initialLocale()));
  const [ready, setReady] = useState(false);

  /** Опросить игру, статус мода и пакет; вызывается после каждой операции. */
  const refresh = useCallback(async () => {
    dispatch({ type: "refreshStart" });
    try {
      const [game, payload] = await Promise.all([platform.detectGame(), platform.payloadStatus()]);
      dispatch({ type: "payload", payload });
      const status = game ? await platform.statusMod(game.path) : null;
      dispatch({ type: "refreshDone", game, status });
    } catch (error) {
      dispatch({ type: "fail", code: errorMessage(error) });
    }
  }, [platform]);

  useEffect(() => {
    let alive = true;
    void Promise.all([platform.systemLocale(), platform.payloadStatus()])
      .then(([system, payload]) => {
        if (!alive) return;
        dispatch({ type: "setLocale", locale: savedLocale() ?? localeFromSystem(system) });
        dispatch({ type: "payload", payload });
        setReady(true);
      })
      .catch((error: unknown) => {
        if (!alive) return;
        dispatch({ type: "fail", code: errorMessage(error) });
        setReady(true);
      });
    return () => {
      alive = false;
    };
  }, [platform]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // BUG-0055: копия exe в профиле — до первого клика по ярлыку.
  useEffect(() => {
    void platform
      .managerCopy()
      .then((copy) => dispatch({ type: "managerCopy", copy }))
      .catch(() => undefined);
  }, [platform]);

  // BUG-0059: ярлык, созданный раньше, — состояние «ярлык создан», не кнопка.
  useEffect(() => {
    void platform
      .shortcutStatus()
      .then((path) => {
        if (path) dispatch({ type: "shortcutDone", path });
      })
      .catch(() => undefined);
  }, [platform]);

  // BUG-0056: предложить удалить старый NSIS-менеджер (молча не трогаем).
  useEffect(() => {
    void platform
      .legacyManager()
      .then((legacy) => dispatch({ type: "legacy", legacy }))
      .catch(() => undefined);
  }, [platform]);

  useEffect(
    () => platform.onProgress((progress) => dispatch({ type: "progress", progress })),
    [platform],
  );

  useEffect(
    () => platform.onPayloadProgress((progress) => dispatch({ type: "payloadProgress", progress })),
    [platform],
  );

  /** Язык, на котором запустится игра: язык интерфейса, если он есть в пакете. */
  const installLang = startLang(state.locale, state.payload?.langs ?? []);

  const install = useCallback(async () => {
    if (!state.game?.path) return;
    dispatch({ type: "opStart", op: "install" });
    try {
      // Пакета может не быть (exe ~5 МБ): сначала скачиваем и распаковываем,
      // прогресс идёт событием `payload-progress`, затем обычная установка.
      let payload = state.payload;
      if (!payload?.exists) {
        payload = await platform.ensurePayload();
        dispatch({ type: "payload", payload });
      }
      const result = await platform.install({
        gameDir: state.game.path,
        lang: startLang(state.locale, payload?.langs ?? []),
      });
      dispatch({ type: "opDone", op: "install", result });
      void refresh();
    } catch (error) {
      dispatch({ type: "fail", code: errorMessage(error) });
    }
  }, [platform, refresh, state.game?.path, state.locale, state.payload]);

  const update = useCallback(async () => {
    if (!state.game?.path) return;
    dispatch({ type: "opStart", op: "update" });
    try {
      // Кэш могли почистить после установки — пакет нужен и для обновления.
      if (!state.payload?.exists) {
        const payload = await platform.ensurePayload();
        dispatch({ type: "payload", payload });
      }
      const result = await platform.updateMod(state.game.path);
      dispatch({ type: "opDone", op: "update", result });
      void refresh();
    } catch (error) {
      dispatch({ type: "fail", code: errorMessage(error) });
    }
  }, [platform, refresh, state.game?.path, state.payload?.exists]);

  const retry = useCallback(() => {
    if (state.op === "update") void update();
    else void install();
  }, [install, state.op, update]);

  const uninstall = useCallback(async () => {
    if (!state.game?.path) return;
    dispatch({ type: "uninstallStart" });
    try {
      const result = await platform.uninstall(state.game.path);
      dispatch({ type: "uninstallDone", result });
      void refresh();
    } catch (error) {
      dispatch({ type: "fail", code: errorMessage(error) });
    }
  }, [platform, refresh, state.game?.path]);

  const verify = useCallback(async () => {
    if (!state.game?.path) return;
    dispatch({ type: "verifyStart" });
    try {
      const result = await platform.verify(state.game.path);
      dispatch({ type: "verifyDone", result });
    } catch (error) {
      dispatch({ type: "fail", code: errorMessage(error) });
    }
  }, [platform, state.game?.path]);

  const chooseFolder = useCallback(async () => {
    try {
      const folder = await platform.chooseFolder();
      if (!folder) return;
      const probe = await platform.probeGame(folder);
      if (probe.game) {
        const status = await platform.statusMod(probe.game.path);
        dispatch({ type: "probeDone", game: probe.game, status });
      } else {
        dispatch({ type: "probeFailed", code: "game-invalid", missing: probe.check.missing });
      }
    } catch (error) {
      dispatch({ type: "fail", code: errorMessage(error) });
    }
  }, [platform]);

  const setLocale = useCallback((locale: Locale) => {
    persistLocale(locale);
    dispatch({ type: "setLocale", locale });
  }, []);

  const launchGame = useCallback(async () => {
    if (!state.game?.path) return;
    try {
      await platform.launchGame(state.game.path);
    } catch (error) {
      dispatch({ type: "fail", code: errorMessage(error) });
    }
  }, [platform, state.game?.path]);

  const openFolder = useCallback(async () => {
    if (!state.game?.path) return;
    try {
      await platform.openFolder(state.game.path);
    } catch (error) {
      dispatch({ type: "fail", code: errorMessage(error) });
    }
  }, [platform, state.game?.path]);

  const createShortcut = useCallback(async () => {
    dispatch({ type: "shortcutStart" });
    try {
      const path = await platform.createShortcut();
      dispatch({ type: "shortcutDone", path });
    } catch (error) {
      dispatch({ type: "shortcutFail", code: errorMessage(error) });
    }
  }, [platform]);

  const removeLegacyManager = useCallback(async () => {
    dispatch({ type: "legacyRemoveStart" });
    try {
      const result = await platform.removeLegacyManager();
      dispatch({ type: "legacyRemoveDone", result });
    } catch (error) {
      dispatch({
        type: "legacyRemoveDone",
        result: { removed: [], failed: [errorMessage(error)], uninstallerStarted: false },
      });
    }
  }, [platform]);

  const dismissLegacy = useCallback(() => dispatch({ type: "legacyDismiss" }), []);

  const clearError = useCallback(() => {
    dispatch({ type: "clearError" });
  }, []);

  return {
    state,
    ready,
    installLang,
    refresh,
    install,
    update,
    retry,
    uninstall,
    verify,
    chooseFolder,
    setLocale,
    launchGame,
    openFolder,
    createShortcut,
    removeLegacyManager,
    dismissLegacy,
    clearError,
  };
}

export type ManagerController = ReturnType<typeof useManager>;
