import { useTranslation } from "react-i18next";

import { LINKS, SITE } from "@/shared/config";
import { BoostyIcon, Container, cx, GitHubIcon, PatreonIcon, SteamIcon } from "@/shared/ui";

import { styles } from "./Footer.styles";

export const ROOT = "Footer";

export const Footer = () => {
  const { t } = useTranslation();

  return (
    <footer className={cx(styles.footer)} data-testid={ROOT}>
      <Container>
        <h2 className={cx(styles.title)}>{t("Legal notice")}</h2>
        <p className={cx(styles.text)}>
          {t(
            "An unofficial fan mod, not affiliated with Anduo Games. All rights to the game and its content belong to Anduo Games. A licensed copy is required. 18+ content: the translation keeps adult scenes and language without censorship or softening.",
          )}
        </p>

        <h2 className={cx(styles.title)}>{t("Links")}</h2>
        <ul className={cx(styles.links)}>
          <li className={cx(styles.item)}>
            <a className={cx(styles.link)} href={LINKS.github} data-testid={`${ROOT}--github`}>
              <GitHubIcon size={17} />
              {t("GitHub — source and releases")}
            </a>
            <span className={cx(styles.note)}>
              {t("Source code and all translation files are public.")}
            </span>
          </li>
          <li className={cx(styles.item)}>
            <a
              className={cx(styles.link)}
              href={LINKS.steamGuide}
              data-testid={`${ROOT}--steam-guide`}
            >
              <SteamIcon size={17} />
              {t("Steam guide — how to install")}
            </a>
            <span className={cx(styles.note)}>
              {t("Screenshots, the language panel and removal — all in one page.")}
            </span>
          </li>
          <li className={cx(styles.item)}>
            <a className={cx(styles.link)} href={LINKS.boosty} data-testid={`${ROOT}--boosty`}>
              <BoostyIcon size={17} />
              {t("Boosty — support the author")}
            </a>
            <span className={cx(styles.note)}>{t("Project news and voluntary support.")}</span>
          </li>
          <li className={cx(styles.item)}>
            <a className={cx(styles.link)} href={LINKS.patreon} data-testid={`${ROOT}--patreon`}>
              <PatreonIcon size={17} />
              {t("Patreon — support the author")}
            </a>
            <span className={cx(styles.note)}>
              {t("An alternative way to support the project.")}
            </span>
          </li>
        </ul>

        <p className={cx(styles.built)} data-testid={`${ROOT}--built`}>
          <a href={LINKS.github}>Third-Crisis-Neon-Nights-Mods</a> ·{" "}
          {t("Data updated {date}.", { date: SITE.builtAt })}
        </p>
      </Container>
    </footer>
  );
};
