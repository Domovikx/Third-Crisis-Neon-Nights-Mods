/**
 * Текст диагностики для кнопки «Скопировать»: то, что человек приложит к отчёту.
 * Без сети и без телеметрии — только состояние окна и хвост ошибки.
 */
import type { ManagerState } from "./flow";

export function diagnosticsText(state: ManagerState, appVersion: string): string {
  const lines = [
    `app ${appVersion}`,
    `locale ${state.locale}`,
    `translate ${state.translateLang ?? "-"}`,
    `screen ${state.screen}`,
    `game ${state.game?.path ?? "-"}`,
    `build ${state.game?.buildId ?? "-"}`,
    `installed ${state.status?.installed ? "yes" : "no"}`,
    `modVersion ${state.status?.version ?? "-"}`,
    `modLang ${state.status?.lang ?? "-"}`,
    `payload ${state.payload?.version ?? "-"} (${state.payload?.exists ? "found" : "missing"})`,
    `error ${state.error ?? "-"}`,
  ];
  return lines.join("\n");
}
