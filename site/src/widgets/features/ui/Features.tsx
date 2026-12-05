import { useTranslation } from "react-i18next";

import {
  BookIcon,
  GlobeIcon,
  LayoutIcon,
  RefreshIcon,
  Section,
  ShieldIcon,
  TypeIcon,
  cx,
} from "@/shared/ui";

import { styles } from "./Features.styles";

export const ROOT = "Features";

const CARDS = [
  [
    BookIcon,
    "The whole story",
    "Every line of dialogue, narration, thoughts and scene text — the plot reads in your language from the first scene to the last.",
  ],
  [
    LayoutIcon,
    "Menus and interface",
    "Main menu, settings, inventory, quest log, tooltips and popups — no English left in the UI.",
  ],
  [
    TypeIcon,
    "Formatting stays",
    "Italics, colours and emphasis look the same as in the original: nothing is flattened, dropped or turned into plain text.",
  ],
  [
    GlobeIcon,
    "Chinese, Japanese, Korean — no empty boxes",
    "CJK text renders with proper fonts and line spacing, so characters don't turn into squares.",
  ],
  [
    RefreshIcon,
    "Switch language whenever you want",
    "Click the language chip in the bottom-right corner and pick a language — the game remembers it after a restart, and English is always one click away.",
  ],
  [
    ShieldIcon,
    "Your game stays vanilla",
    "No game file is modified: the translation is added next to the game and loaded at start. Uninstall and you're back to the English original — saves untouched.",
  ],
] as const;

export const Features = () => {
  const { t } = useTranslation();

  return (
    <div data-testid={ROOT}>
      <Section id="features" title={t("What's translated")} testId={`${ROOT}--section`}>
        <p className={cx(styles.lead)} data-testid={`${ROOT}--lead`}>
          {t(
            "Everything you read in the game — story, dialogue, menus, items and quests — is in your language. Voice and art stay original.",
          )}
        </p>
        <div className={cx(styles.grid)} data-testid={`${ROOT}--grid`}>
          {CARDS.map(([Icon, title, text], i) => (
            <article className={cx(styles.card)} key={title} data-testid={`${ROOT}--card-${i}`}>
              <span className={cx(styles.icon)}>
                <Icon size={20} />
              </span>
              <h3 className={cx(styles.cardTitle)}>{t(title)}</h3>
              <p className={cx(styles.cardText)}>{t(text)}</p>
            </article>
          ))}
        </div>
      </Section>
    </div>
  );
};
