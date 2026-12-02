import type { Locale } from "@/i18n";
import { t } from "@/i18n";
import { cx } from "@/ui/cx";
import { BoostyIcon, GithubIcon, PatreonIcon, SteamIcon } from "@/ui/icons";

import { styles } from "./Links.styles";

export const ROOT = "Links";

/**
 * Ссылки проекта в подвале: поддержка (Boosty, Patreon) и «где нас читают»
 * (GitHub, руководство в Steam). Кнопка без адреса не прячется, а disabled
 * с пометкой «скоро» — чтобы не было мёртвых ссылок.
 */
export function Links(props: {
  locale: Locale;
  onBoosty: () => void;
  onPatreon: () => void;
  onGithub: () => void;
  /** Руководства в Steam ещё нет — кнопка disabled, как только появится, дать URL. */
  steamGuideUrl?: string | null;
  onSteamGuide?: () => void;
}) {
  const tr = (key: Parameters<typeof t>[1]) => t(props.locale, key);
  const guideReady = Boolean(props.steamGuideUrl && props.onSteamGuide);
  return (
    <div className={cx(styles.root)} data-testid={ROOT}>
      <span className={cx(styles.group)}>{tr("supportAction")}:</span>
      <button
        type="button"
        className={cx(styles.link)}
        onClick={props.onBoosty}
        data-testid={`${ROOT}--boosty`}
      >
        <BoostyIcon size={14} />
        <span>Boosty</span>
      </button>
      <button
        type="button"
        className={cx(styles.link)}
        onClick={props.onPatreon}
        data-testid={`${ROOT}--patreon`}
      >
        <PatreonIcon size={14} />
        <span>Patreon</span>
      </button>
      <span className={cx(styles.sep)} aria-hidden>
        ·
      </span>
      <button
        type="button"
        className={cx(styles.link)}
        onClick={props.onGithub}
        data-testid={`${ROOT}--github`}
      >
        <GithubIcon size={14} />
        <span>GitHub</span>
      </button>
      <button
        type="button"
        className={cx(styles.link, !guideReady && styles.linkDisabled)}
        onClick={guideReady ? props.onSteamGuide : undefined}
        disabled={!guideReady}
        title={guideReady ? undefined : tr("soonLink")}
        data-testid={`${ROOT}--steam-guide`}
      >
        <SteamIcon size={14} />
        <span>{tr("steamGuide")}</span>
        {guideReady ? null : <span className={cx(styles.badge)}>{tr("soonLink")}</span>}
      </button>
    </div>
  );
}
