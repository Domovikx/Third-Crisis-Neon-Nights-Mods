import { useTranslation } from "react-i18next";

import { Section, cx } from "@/shared/ui";

import { styles } from "./Faq.styles";

export const ROOT = "Faq";

const ITEMS = [
  ["Is it free?", "Yes. Download and play; donations are optional and unlock nothing."],
  [
    "Will it break my saves?",
    "No. Saves live outside the mod folder and are never touched. The mod does not modify game files.",
  ],
  [
    "How big is the download?",
    "The manager is about 6 MB and downloads the full package (about 5 MB) on first install. The full package alone is about 5 MB.",
  ],
  [
    "What happens when the game updates?",
    "Install the latest build from the releases page — it brings the new text with it.",
  ],
  [
    "My antivirus flags dwmapi.dll. Is it a virus?",
    "No. It is a small loader that picks up the translation DLL at start and has no network access. Antivirus heuristics sometimes flag a substituted system DLL; add the game folder to exclusions and restore the file with the manager or from the archive.",
  ],
  [
    "Steam removed dwmapi.dll after verifying files. What now?",
    "File verification removes everything that is not part of the original game; that is expected and proves the game files are not modified. The mod folder stays; run the manager or extract the archive again and the loader is back.",
  ],
  [
    "How do I change the language?",
    "Click the language chip in the bottom-right corner to open the language panel. The game remembers your choice after a restart. English is the original with no dictionary.",
  ],
  [
    "Where are the logs?",
    "In the mod folder: NeonTranslatorDX.log. Attach it when reporting a bug.",
  ],
  [
    "Manager or full package?",
    "The file set is identical. The manager finds the game, verifies files, updates and removes the mod. The full package does the same by extraction, for portable setups or locked-down antivirus.",
  ],
] as const;

export const Faq = () => {
  const { t } = useTranslation();

  return (
    <div data-testid={ROOT}>
      <Section id="faq" title={t("Frequently asked questions")} testId={`${ROOT}--section`}>
        <div className={cx(styles.list)} data-testid={`${ROOT}--list`}>
          {ITEMS.map(([q, a], i) => (
            <details className={cx(styles.item)} key={q} data-testid={`${ROOT}--item-${i}`}>
              <summary className={cx(styles.question)}>{t(q)}</summary>
              <p className={cx(styles.answer)}>{t(a)}</p>
            </details>
          ))}
        </div>
      </Section>
    </div>
  );
};
