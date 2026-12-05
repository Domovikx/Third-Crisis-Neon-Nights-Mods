import { useTranslation } from "react-i18next";

import { LANG_LABELS, LANGUAGE_ROWS, type Lang } from "@/shared/config";
import { Section, cx } from "@/shared/ui";

import { styles } from "./Languages.styles";

export const ROOT = "Languages";

export const Languages = () => {
  const { t } = useTranslation();

  return (
    <div data-testid={ROOT}>
      <Section id="languages" title={t("Languages")} testId={`${ROOT}--section`}>
        <p className={cx(styles.lead)} data-testid={`${ROOT}--lead`}>
          {t(
            "Ten languages plus the English original. Click the language chip in the bottom-right corner and pick yours — the whole story, menus and item descriptions are already in it.",
          )}
        </p>
        <ul className={cx(styles.grid)} data-testid={`${ROOT}--grid`}>
          {LANGUAGE_ROWS.map((row) => (
            <li className={cx(styles.card)} key={row.code} data-testid={`${ROOT}--${row.code}`}>
              <span className={cx(styles.name)} lang={row.code}>
                {LANG_LABELS[row.code as Lang] ?? row.name}
              </span>
              <span className={cx(styles.meta)}>
                <span className={cx(styles.code)}>{row.code.toUpperCase()}</span> · {t("Full text")}
              </span>
            </li>
          ))}
        </ul>
        <p className={cx(styles.source)} data-testid={`${ROOT}--source`}>
          {t("English is the source: no dictionary is needed, the game runs as is.")}
        </p>
      </Section>
    </div>
  );
};
