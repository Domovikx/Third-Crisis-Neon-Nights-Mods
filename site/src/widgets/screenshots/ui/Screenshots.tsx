import { useTranslation } from "react-i18next";

import { Section, cx } from "@/shared/ui";

import { styles } from "./Screenshots.styles";

export const ROOT = "Screenshots";

const SHOTS = [
  ["menu-en.jpg", "Main menu: the English original"],
  ["menu-ru.jpg", "Main menu: Russian translation"],
  ["play-zh.jpg", "In-game dialogue in Chinese"],
] as const;

export const Screenshots = () => {
  const { t } = useTranslation();
  const base = import.meta.env.BASE_URL;

  return (
    <div data-testid={ROOT}>
      <Section id="shots" title={t("Screenshots")} testId={`${ROOT}--section`}>
        <p className={cx(styles.lead)} data-testid={`${ROOT}--lead`}>
          {t(
            "From the live game, not mock-ups: the English original next to the translated menu, and a Chinese dialogue with the proper CJK font.",
          )}
        </p>
        <div className={cx(styles.grid)} data-testid={`${ROOT}--grid`}>
          {SHOTS.map(([file, caption], i) => (
            <figure className={cx(styles.shot)} key={file} data-testid={`${ROOT}--${i}`}>
              <a href={`${base}shots/${file}`} target="_blank" rel="noreferrer">
                <img
                  className={cx(styles.img)}
                  src={`${base}shots/${file}`}
                  width={1440}
                  height={810}
                  loading="lazy"
                  decoding="async"
                  alt={t(caption)}
                />
              </a>
              <figcaption className={cx(styles.caption)}>{t(caption)}</figcaption>
            </figure>
          ))}
        </div>
      </Section>
    </div>
  );
};
