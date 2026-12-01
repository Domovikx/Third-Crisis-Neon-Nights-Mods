import { useEffect } from "react";
import { useTranslation } from "react-i18next";

import { cx } from "@/shared/ui";

import { styles } from "./App.styles";

import { Faq } from "@/widgets/faq";
import { Features } from "@/widgets/features";
import { Feedback } from "@/widgets/feedback";
import { Footer } from "@/widgets/footer";
import { Header } from "@/widgets/header";
import { Hero } from "@/widgets/hero";
import { Stats } from "@/widgets/stats";
import { Install } from "@/widgets/install";
import { Languages } from "@/widgets/languages";
import { Screenshots } from "@/widgets/screenshots";

/** Переход по якорю после первой отрисовки (SPA рендерится позже браузера). */
const useHashScroll = (): void => {
  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (!hash) return;
    requestAnimationFrame(() => {
      document.getElementById(hash)?.scrollIntoView({ block: "start" });
    });
  }, []);
};

export const App = () => {
  const { t } = useTranslation();
  useHashScroll();

  return (
    <>
      <a className={cx(styles.skip)} href="#main" data-testid="SkipLink">
        {t("Skip to content")}
      </a>
      <Header />
      <main id="main" data-testid="main">
        <Hero />
        <Stats />
        <Screenshots />
        <Features />
        <Languages />
        <Install />
        <Faq />
        <Feedback />
      </main>
      <Footer />
    </>
  );
};
