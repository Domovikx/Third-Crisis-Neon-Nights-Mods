import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { LINKS, SITE, downloadUrl } from "@/shared/config";
import { assetSize, fetchAssetSizes, formatSize, type AssetSizes } from "@/shared/lib";
import { Container, cx } from "@/shared/ui";

import { styles } from "./Hero.styles";

export const ROOT = "Hero";

export const Hero = () => {
  const { t, i18n } = useTranslation();
  const [sizes, setSizes] = useState<AssetSizes>({});

  useEffect(() => {
    void fetchAssetSizes().then(setSizes);
  }, []);

  const manager = formatSize(assetSize(sizes, "manager"), i18n.language);
  const archive = formatSize(assetSize(sizes, "archive"), i18n.language);

  return (
    <section className={cx(styles.hero)} data-testid={ROOT}>
      <Container>
        <p className={cx(styles.kicker)} data-testid={`${ROOT}--kicker`}>
          {t("Unofficial fan translation · not affiliated with Anduo Games")}
        </p>
        <h1 className={cx(styles.title)} data-testid={`${ROOT}--title`}>
          {t("Third Crisis: Neon Nights, in your language")}
        </h1>
        <p className={cx(styles.lead)} data-testid={`${ROOT}--lead`}>
          {t(
            "A full text translation for the copy you already own on Steam: story, dialogue, menus and item descriptions. Original voice and art stay untouched.",
          )}
        </p>
        <div className={cx(styles.badges)} data-testid={`${ROOT}--badges`}>
          <span className={cx(styles.badge, styles.accent)} data-testid={`${ROOT}--badge-langs`}>
            {t("{langs} languages · all translatable text", { langs: String(SITE.langs) })}
          </span>
          <span className={cx(styles.badge)} data-testid={`${ROOT}--badge-free`}>
            {t("Free")}
          </span>
          <span className={cx(styles.badge, styles.age)} data-testid={`${ROOT}--badge-age`}>
            {t("18+ · uncensored")}
          </span>
        </div>
        <div className={cx(styles.cta)} data-testid={`${ROOT}--cta`}>
          <a
            className={cx(styles.primary)}
            href={downloadUrl("manager")}
            data-testid={`${ROOT}--manager`}
          >
            {t("Download for Windows")}
            {manager ? ` — ${manager}` : ""}
          </a>
          <a
            className={cx(styles.ghost)}
            href={downloadUrl("manual")}
            data-testid={`${ROOT}--manual`}
          >
            {t("No .exe? Manual archive")}
            {archive ? ` (${archive})` : ""}
          </a>
        </div>
        <p className={cx(styles.note)} data-testid={`${ROOT}--note`}>
          {t(
            "A small portable exe: finds your Steam copy, downloads the language pack on first install and removes without leftovers. Your saves stay where they are.",
          )}
        </p>
        <p className={cx(styles.version)}>
          <a href={LINKS.releases}>
            {t("v{version} — see what changed", { version: SITE.version })}
          </a>
        </p>
      </Container>
    </section>
  );
};
