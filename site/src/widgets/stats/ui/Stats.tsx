import { useTranslation } from "react-i18next";

import { SITE } from "@/shared/config";
import { Container, cx } from "@/shared/ui";

import { styles } from "./Stats.styles";

export const ROOT = "Stats";

const group = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

export const Stats = () => {
  const { t } = useTranslation();

  return (
    <section className={cx(styles.wrap)} aria-label={t("Translation coverage")} data-testid={ROOT}>
      <Container>
        <div className={cx(styles.grid)}>
          <div className={cx(styles.item)}>
            <span className={cx(styles.value)} data-testid={`${ROOT}--lines`}>
              {group(SITE.lines)}
            </span>
            <span className={cx(styles.label)}>{t("lines of story and UI per language")}</span>
          </div>
          <div className={cx(styles.item)}>
            <span className={cx(styles.value)} data-testid={`${ROOT}--langs`}>
              {SITE.langs}
            </span>
            <span className={cx(styles.label)}>{t("languages + the English original")}</span>
          </div>
          <div className={cx(styles.item)}>
            <span className={cx(styles.value)} data-testid={`${ROOT}--missing`}>
              {SITE.missing}
            </span>
            <span className={cx(styles.label)}>{t("lines left in English")}</span>
          </div>
        </div>
      </Container>
    </section>
  );
};
