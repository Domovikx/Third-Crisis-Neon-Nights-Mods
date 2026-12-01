import { useTranslation } from "react-i18next";

import { Section, cx } from "@/shared/ui";

import { styles } from "./Screenshots.styles";

export const ROOT = "Screenshots";

const SHOTS = [
  ["menu-en.jpg", "Main menu: the English original"],
  ["menu-ru.jpg", "Main menu: Russian translation"],
  ["language-en.jpg", "Language page: ten translations and English"],
  ["language-zh.jpg", "Language page in Chinese"],
  ["quest-ru.jpg", "Quest journal in Russian"],
  ["inventory-ru.jpg", "Inventory and item descriptions in Russian"],
  ["dialogue-ru.jpg", "Dialogue in Russian"],
  ["play-zh.jpg", "In-game dialogue in Chinese"],
  ["settings-ru.jpg", "Settings in Russian"],
] as const;

export const Screenshots = () => {
  const { t } = useTranslation();
  const base = import.meta.env.BASE_URL;

  return (
    <div data-testid={ROOT}>
      <Section id="shots" title={t("Screenshots")} testId={`${ROOT}--section`}>
        <p className={cx(styles.lead)} data-testid={`${ROOT}--lead`}>
          {t(
            "Menus, quests, inventory and dialogue — the same game in English, Russian and Chinese.",
          )}
        </p>
        <div className={cx(styles.viewport)} data-testid={`${ROOT}--grid`}>
          <div className={cx(styles.track)}>
            {[0, 1].map((copy) => (
              <div className={cx(styles.group)} key={copy} aria-hidden={copy === 1}>
                {SHOTS.map(([file, caption], i) => (
                  <figure
                    className={cx(styles.slide)}
                    key={`${copy}-${file}`}
                    data-testid={copy === 0 ? `${ROOT}--${i}` : undefined}
                  >
                    <a href={`${base}shots/${file}`} target="_blank" rel="noreferrer">
                      <img
                        className={cx(styles.img)}
                        src={`${base}shots/${file}`}
                        width={1440}
                        height={810}
                        decoding="async"
                        alt={t(caption)}
                      />
                    </a>
                    <figcaption className={cx(styles.caption)}>{t(caption)}</figcaption>
                  </figure>
                ))}
              </div>
            ))}
          </div>
        </div>
      </Section>
    </div>
  );
};
