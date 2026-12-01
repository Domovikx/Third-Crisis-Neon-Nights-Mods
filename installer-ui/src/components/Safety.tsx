import type { Locale } from "@/i18n";
import { t } from "@/i18n";
import { cx } from "@/ui/cx";
import { HeartIcon, ShieldIcon } from "@/ui/icons";
import { Chip, Disclosure } from "@/ui/primitives";

import { styles } from "./Safety.styles";

export const TRUST_ROOT = "TrustStrip";
export const SECURITY_ROOT = "SecurityPanel";

/**
 * Чипы доверия — три факта, которые снимают главный страх перед неподписанным
 * exe: сохранения, файлы Steam, офлайн. Четвёртый — ссылка на исходники.
 */
export function TrustStrip(props: { locale: Locale; onOpen: () => void }) {
  const tr = (key: Parameters<typeof t>[1]) => t(props.locale, key);
  return (
    <div className={cx(styles.strip)} data-testid={TRUST_ROOT}>
      <Chip icon={<ShieldIcon size={14} />}>{tr("trustSaves")}</Chip>
      <Chip icon={<ShieldIcon size={14} />}>{tr("trustSteam")}</Chip>
      <Chip icon={<ShieldIcon size={14} />}>{tr("trustOffline")}</Chip>
      <Chip onClick={props.onOpen} testId={`${TRUST_ROOT}--source`}>
        {tr("trustSource")}
      </Chip>
    </div>
  );
}

/**
 * «Безопасность и антивирус» — то, что человек должен прочитать ДО нажатия
 * установки: что именно кладём в игру, почему антивирус ругается на
 * `dwmapi.dll` и где исходники.
 */
export function SecurityPanel(props: { locale: Locale }) {
  const tr = (key: Parameters<typeof t>[1]) => t(props.locale, key);
  return (
    <Disclosure summary={tr("securityTitle")} testId={SECURITY_ROOT}>
      <ul className={cx(styles.list)}>
        <li>{tr("securityFiles")}</li>
        <li>{tr("securitySaves")}</li>
        <li>{tr("securityOffline")}</li>
        <li>{tr("securitySmartScreen")}</li>
        <li>{tr("securityAntivirus")}</li>
      </ul>
    </Disclosure>
  );
}

/** Строка «Поддержать перевод» для подвала. */
export function SupportLink(props: { locale: Locale; onOpen: () => void }) {
  return (
    <button
      type="button"
      className={cx(styles.support)}
      onClick={props.onOpen}
      data-testid="SupportLink"
    >
      <HeartIcon size={14} />
      <span>{t(props.locale, "supportAction")}</span>
    </button>
  );
}
