import type { Locale } from "@/i18n";
import { errorText, t } from "@/i18n";
import { cx } from "@/ui/cx";
import { Button, Note, Panel } from "@/ui/primitives";
import { ExternalIcon } from "@/ui/icons";

import { styles } from "./cards.styles";

export const ROOT = "NotFoundCard";

const EXE = "Third Crisis Neon Nights.exe";

/** S1: игру не нашли — два выхода (Steam или папка вручную) и как её найти. */
export function NotFoundCard(props: {
  locale: Locale;
  busy: boolean;
  folderError: string | null;
  folderMissing: string[];
  payloadMissing: boolean;
  onChooseFolder: () => void;
  onOpenSteam: () => void;
}) {
  const tr = (key: Parameters<typeof t>[1], vars?: Record<string, string | number>) =>
    t(props.locale, key, vars);
  return (
    <Panel testId={ROOT}>
      <p className={cx(styles.lead)}>{tr("gameNotFoundBody", { exe: EXE })}</p>

      {props.folderError ? (
        <Note tone="warn">
          {props.folderMissing.length
            ? tr("folderInvalid", { missing: props.folderMissing.join(", ") })
            : errorText(props.locale, props.folderError)}
        </Note>
      ) : null}

      <div className={cx(styles.actionsStart)}>
        <Button
          variant="primary"
          onClick={props.onChooseFolder}
          disabled={props.busy}
          testId={`${ROOT}--choose`}
        >
          {tr("chooseFolder")}
        </Button>
        <button
          type="button"
          className={cx(styles.link)}
          onClick={props.onOpenSteam}
          data-testid={`${ROOT}--steam`}
        >
          <span>{tr("openSteamPage")}</span>
          <ExternalIcon size={12} />
        </button>
      </div>

      <div data-testid={`${ROOT}--how`}>
        <h3 className={cx(styles.subhead)}>{tr("findFolderAction")}</h3>
        <p className={cx(styles.muted)}>{tr("findFolderBody")}</p>
      </div>

      <p className={cx(styles.muted)}>{tr("winNote")}</p>
      {props.payloadMissing ? <Note tone="warn">{tr("payloadMissing")}</Note> : null}
    </Panel>
  );
}
