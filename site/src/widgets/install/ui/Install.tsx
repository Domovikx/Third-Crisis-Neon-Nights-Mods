import { useTranslation } from "react-i18next";

import { LINKS, downloadUrl } from "@/shared/config";
import { Section, cx } from "@/shared/ui";

import { styles } from "./Install.styles";

export const ROOT = "Install";

export const Install = () => {
  const { t } = useTranslation();

  return (
    <div data-testid={ROOT}>
      <Section id="install" title={t("Installation")} testId={`${ROOT}--section`}>
        <p className={cx(styles.lead)} data-testid={`${ROOT}--lead`}>
          {t(
            "Two ways: the manager and the manual archive. Both produce the same layout, install over an existing copy and leave nothing behind.",
          )}
        </p>

        <div className={cx(styles.grid)}>
          <article className={cx(styles.card)} data-testid={`${ROOT}--manager`}>
            <h3 className={cx(styles.cardTitle)}>{t("Manager")}</h3>
            <p className={cx(styles.text)}>
              {t(
                "A portable exe (about 6 MB). It finds the Steam copy, downloads the 5 MB language pack on first install, verifies integrity, updates and removes the mod without leftovers.",
              )}
            </p>
            <a
              className={cx(styles.link)}
              href={downloadUrl("manager")}
              data-testid={`${ROOT}--manager-download`}
            >
              {t("Download the manager")}
            </a>
          </article>
          <article className={cx(styles.card)} data-testid={`${ROOT}--manual`}>
            <h3 className={cx(styles.cardTitle)}>{t("Manual archive (7z)")}</h3>
            <p className={cx(styles.text)}>
              {t(
                "Unpack the archive into the game folder — that's the whole install. Nothing to run. Useful when antivirus blocks executables.",
              )}
            </p>
            <a
              className={cx(styles.link)}
              href={downloadUrl("manual")}
              data-testid={`${ROOT}--archive`}
            >
              {t("Download the archive")}
            </a>
          </article>
        </div>

        <figure className={cx(styles.shot)} data-testid={`${ROOT}--shot`}>
          <img
            className={cx(styles.shotImage)}
            src={`${import.meta.env.BASE_URL}shots/manager.jpg`}
            srcSet={`${import.meta.env.BASE_URL}shots/manager@360.jpg 360w, ${import.meta.env.BASE_URL}shots/manager@720.jpg 720w, ${import.meta.env.BASE_URL}shots/manager.jpg 1193w`}
            sizes="(max-width: 760px) 100vw, 760px"
            alt={t("Manager window: the game is found and the translation is ready.")}
            width={1193}
            height={918}
            loading="lazy"
            decoding="async"
          />
        </figure>

        <h3 className={cx(styles.subhead)}>{t("Two steps")}</h3>
        <p className={cx(styles.note)}>
          {t("Requires the Steam version — you already have it.")}{" "}
          <a href={LINKS.steam} data-testid={`${ROOT}--steam-link`}>
            {t("Open the Steam page")}
          </a>
        </p>
        <ol className={cx(styles.steps)} data-testid={`${ROOT}--steps`}>
          <li>
            {t(
              "Download and run the portable manager — no installation; it finds the game itself.",
            )}
          </li>
          <li>{t("Start the game and click the language chip in the bottom-right corner.")}</li>
        </ol>

        <p className={cx(styles.note)}>
          {t(
            "Two things are added: one loader next to the game .exe and one folder inside the game. Delete both and the game is untouched.",
          )}
        </p>

        <div className={cx(styles.callout)} data-testid={`${ROOT}--smartscreen`}>
          <h3 className={cx(styles.cardTitle)}>{t("Windows blocked the manager?")}</h3>
          <p className={cx(styles.text)}>
            {t(
              "Windows may warn about an unsigned program: in the “Security Warning — Open file” window click Run; if SmartScreen appears instead, click More info → Run anyway. To avoid the prompt every time, untick “Always ask before opening this file” or move the exe to a permanent folder — the manager keeps a copy in your user profile and the shortcut points there. If antivirus deleted files, use the 7z archive above.",
            )}
          </p>
        </div>

        <div className={cx(styles.callout)} data-testid={`${ROOT}--legacy`}>
          <p className={cx(styles.text)}>
            {t(
              "If you used an older manager (2026.12.04 or earlier), remove it: the portable manager offers this on first launch. The old shortcut still mentions F9.",
            )}
          </p>
        </div>

        <div className={cx(styles.callout)} data-testid={`${ROOT}--uninstall`}>
          <h3 className={cx(styles.cardTitle)}>{t("Uninstall without leftovers")}</h3>
          <p className={cx(styles.text)}>
            {t(
              "Use Remove in the manager, or delete dwmapi.dll and the mods/NeonTranslatorDX/ folder. The game returns to English; saves and game files are untouched.",
            )}
          </p>
        </div>
      </Section>
    </div>
  );
};
