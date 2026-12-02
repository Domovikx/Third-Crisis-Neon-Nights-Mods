import type { Locale } from "@/i18n";
import { t } from "@/i18n";
import { cx } from "@/ui/cx";
import { ExternalIcon, FileCheckIcon, SaveIcon, WifiOffIcon } from "@/ui/icons";
import { Chip } from "@/ui/primitives";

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
      <Chip icon={<SaveIcon size={14} />}>{tr("trustSaves")}</Chip>
      <Chip icon={<FileCheckIcon size={14} />}>{tr("trustSteam")}</Chip>
      <Chip icon={<WifiOffIcon size={14} />}>{tr("trustOffline")}</Chip>
      <button
        type="button"
        className={cx(styles.link)}
        onClick={props.onOpen}
        data-testid={`${TRUST_ROOT}--source`}
      >
        <span>{tr("trustSource")}</span>
        <ExternalIcon size={12} />
      </button>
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
    <div className={cx(styles.block)} data-testid={SECURITY_ROOT}>
      <h3 className={cx(styles.title)}>{tr("securityTitle")}</h3>
      <ul className={cx(styles.list)}>
        <li>{tr("securityFiles")}</li>
        <li>{tr("securitySmartScreen")}</li>
        <li>{tr("securityAntivirus")}</li>
      </ul>
    </div>
  );
}
