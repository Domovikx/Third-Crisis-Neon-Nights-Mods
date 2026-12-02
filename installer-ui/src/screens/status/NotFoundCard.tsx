import type { Locale } from "@/i18n";
import { errorText, t } from "@/i18n";
import { cx } from "@/ui/cx";
import { Button, Disclosure, Note, Panel } from "@/ui/primitives";
import { PlayIcon } from "@/ui/icons";
import { Actions } from "@/components/Actions";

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
  onInstall: () => void;
  onVerify: () => void;
  onUninstall: () => void;
  onPlay: () => void;
  onOpenFolder: () => void;
}) {
  const tr = (key: Parameters<typeof t>[1], vars?: Record<string, string | number>) =>
    t(props.locale, key, vars);
  const noGame = tr("whyNoGame");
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
        <Button onClick={props.onOpenSteam} testId={`${ROOT}--steam`}>
          {tr("openSteamPage")}
        </Button>
      </div>

      <Disclosure summary={tr("findFolderAction")} testId={`${ROOT}--how`}>
        <p className={cx(styles.muted)}>{tr("findFolderBody")}</p>
      </Disclosure>

      <Actions
        locale={props.locale}
        items={[
          {
            id: "install",
            label: tr("actionInstall"),
            variant: "primary",
            disabled: true,
            reason: props.payloadMissing ? tr("whyNoPackage") : noGame,
            onClick: props.onInstall,
          },
          {
            id: "verify",
            label: tr("actionVerify"),
            disabled: true,
            reason: noGame,
            onClick: props.onVerify,
          },
          {
            id: "uninstall",
            label: tr("actionUninstall"),
            variant: "danger",
            disabled: true,
            reason: noGame,
            onClick: props.onUninstall,
          },
          {
            id: "play",
            label: tr("actionPlay"),
            icon: <PlayIcon size={15} />,
            disabled: true,
            reason: noGame,
            onClick: props.onPlay,
          },
          {
            id: "folder",
            label: tr("actionOpenFolder"),
            disabled: true,
            reason: noGame,
            onClick: props.onOpenFolder,
          },
        ]}
      />

      <p className={cx(styles.muted)}>{tr("winNote")}</p>
      {props.payloadMissing ? <Note tone="warn">{tr("payloadMissing")}</Note> : null}
    </Panel>
  );
}
