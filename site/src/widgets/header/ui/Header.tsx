import { useTranslation } from "react-i18next";

import { LanguageSwitcher } from "@/features/language-switcher";
import { LINKS } from "@/shared/config";
import { Container, cx, GitHubIcon } from "@/shared/ui";

import { styles } from "./Header.styles";

export const ROOT = "Header";

const NAV = [
  ["#features", "What's translated"],
  ["#languages", "Languages"],
  ["#shots", "Screenshots"],
  ["#install", "Install"],
  ["#faq", "FAQ"],
  ["#feedback", "Feedback"],
] as const;

export const Header = () => {
  const { t } = useTranslation();

  return (
    <header className={cx(styles.header)} data-testid={ROOT}>
      <Container>
        <div className={cx(styles.inner)} data-testid={`${ROOT}--inner`}>
          <a className={cx(styles.brand)} href="#main" data-testid={`${ROOT}--brand`}>
            NeonTranslatorDX
          </a>
          <nav className={cx(styles.nav)} aria-label={t("Page sections")}>
            {NAV.map(([href, key]) => (
              <a
                className={cx(styles.link)}
                href={href}
                key={href}
                data-testid={`${ROOT}--${href.slice(1)}`}
              >
                {t(key)}
              </a>
            ))}
            <a
              className={cx(styles.iconLink)}
              href={LINKS.github}
              aria-label="GitHub"
              data-testid={`${ROOT}--github`}
            >
              <GitHubIcon size={18} />
            </a>
            <LanguageSwitcher />
          </nav>
        </div>
      </Container>
    </header>
  );
};
