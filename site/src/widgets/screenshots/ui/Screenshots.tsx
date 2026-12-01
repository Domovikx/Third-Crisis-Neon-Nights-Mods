import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";

import { Section, cx } from "@/shared/ui";

import { styles } from "./Screenshots.styles";

export const ROOT = "Screenshots";

/** Порядок продаёт: сначала переведённое меню, потом оригинал, языки, UI, диалоги. */
const SHOTS = [
  ["menu-ru.jpg", "Main menu: Russian translation"],
  ["menu-en.jpg", "Main menu: the English original"],
  ["language-en.jpg", "Language page: ten translations and English"],
  ["language-zh.jpg", "Language page in Chinese"],
  ["quest-ru.jpg", "Quest journal in Russian"],
  ["settings-ru.jpg", "Settings in Russian"],
  ["inventory-ru.jpg", "Inventory and item descriptions in Russian"],
  ["dialogue-ru.jpg", "Dialogue in Russian"],
  ["play-zh.jpg", "In-game dialogue in Chinese"],
] as const;

const LAST = SHOTS.length - 1;

export const Screenshots = () => {
  const { t } = useTranslation();
  const base = import.meta.env.BASE_URL;
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLButtonElement | null>(null);
  /** Куда едем: активная стрелка/клавиша считается от цели, а не от состояния. */
  const targetRef = useRef(0);
  /** Пока идёт наш smooth-скролл, промежуточные scroll-события active не трогают. */
  const programmatic = useRef(false);
  const settleRef = useRef<number | undefined>(undefined);

  const motion = (): ScrollBehavior =>
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "auto"
      : "smooth";

  const goTo = (i: number): void => {
    const next = Math.max(0, Math.min(LAST, i));
    targetRef.current = next;
    setActive(next);
    const stage = stageRef.current;
    if (!stage) return;
    programmatic.current = true;
    if (settleRef.current) window.clearTimeout(settleRef.current);
    settleRef.current = window.setTimeout(() => {
      programmatic.current = false;
    }, 700);
    stage.scrollTo({ left: next * stage.clientWidth, behavior: motion() });
  };

  const openAt = (i: number, opener: HTMLButtonElement): void => {
    targetRef.current = i;
    setActive(i);
    openerRef.current = opener;
    setOpen(true);
  };

  // Пользовательский скролл (свайп, колесо) — единственный случай, когда active
  // берётся из позиции; программный скролл игнорируется, иначе счётчик откатывается.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    let raf = 0;
    const onScroll = (): void => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (programmatic.current) return;
        const total = stage.clientWidth;
        if (!total) return;
        const i = Math.round(stage.scrollLeft / total);
        if (i >= 0 && i <= LAST) {
          targetRef.current = i;
          setActive((prev) => (prev === i ? prev : i));
        }
      });
    };
    stage.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      stage.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
      if (settleRef.current) window.clearTimeout(settleRef.current);
    };
  }, []);

  // Смена размера окна: слайд = 100% ширины, позицию надо пересчитать.
  useEffect(() => {
    const onResize = (): void => {
      const stage = stageRef.current;
      if (stage) stage.scrollTo({ left: targetRef.current * stage.clientWidth, behavior: "auto" });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      closeRef.current?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const step = (delta: number): void => goTo(targetRef.current + delta);

  const onFrameKey = (event: KeyboardEvent): void => {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      step(1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      step(-1);
    } else if (event.key === "Home") {
      event.preventDefault();
      goTo(0);
    } else if (event.key === "End") {
      event.preventDefault();
      goTo(LAST);
    }
  };

  return (
    <Section id="shots" title={t("Screenshots")} testId={`${ROOT}--section`}>
      <p className={cx(styles.lead)} data-testid={`${ROOT}--lead`}>
        {t(
          "Menus, quests, inventory and dialogue — the same game in English, Russian and Chinese.",
        )}
      </p>

      <div
        className={cx(styles.gallery)}
        role="group"
        aria-label={t("Screenshots")}
        data-testid={`${ROOT}--gallery`}
      >
        <div className={cx(styles.frame)} onKeyDown={onFrameKey}>
          <div className={cx(styles.stage)} ref={stageRef} data-testid={`${ROOT}--grid`}>
            <ul className={cx(styles.track)}>
              {SHOTS.map(([file, caption], i) => (
                <li
                  className={cx(styles.slide)}
                  key={file}
                  data-testid={`${ROOT}--${i}`}
                  aria-label={`${i + 1} / ${SHOTS.length}`}
                >
                  <button
                    type="button"
                    className={cx(styles.shotBtn)}
                    tabIndex={i === active ? 0 : -1}
                    onClick={(event) => openAt(i, event.currentTarget)}
                    aria-label={t(caption)}
                  >
                    <img
                      className={cx(styles.img)}
                      src={`${base}shots/${file}`}
                      srcSet={`${base}shots/${file.replace(/\.jpg$/, "@720.jpg")} 720w, ${base}shots/${file} 1440w`}
                      sizes="(max-width: 700px) 100vw, min(900px, 70vw)"
                      width={1440}
                      height={900}
                      loading={i === 0 ? "eager" : "lazy"}
                      fetchPriority={i === 0 ? "high" : "auto"}
                      decoding="async"
                      alt={t(caption)}
                    />
                  </button>
                  <p className={cx(styles.caption)} aria-hidden="true">
                    {t(caption)}
                  </p>
                </li>
              ))}
            </ul>
          </div>

          <button
            type="button"
            className={cx(styles.arrow, styles.arrowLeft)}
            onClick={() => step(-1)}
            disabled={active === 0}
            aria-label={t("Previous screenshot")}
            data-testid={`${ROOT}--prev`}
          >
            ‹
          </button>
          <button
            type="button"
            className={cx(styles.arrow, styles.arrowRight)}
            onClick={() => step(1)}
            disabled={active === LAST}
            aria-label={t("Next screenshot")}
            data-testid={`${ROOT}--next`}
          >
            ›
          </button>
        </div>

        <div className={cx(styles.bar)}>
          <output
            className={cx(styles.counter)}
            aria-live="polite"
            aria-atomic="true"
            data-testid={`${ROOT}--counter`}
          >
            {active + 1} / {SHOTS.length}
          </output>
          <span className={cx(styles.hint)}>{t("Choose a screenshot")}</span>
        </div>

        <ul
          className={cx(styles.thumbs)}
          aria-label={t("Choose a screenshot")}
          data-testid={`${ROOT}--thumbs`}
        >
          {SHOTS.map(([file, caption], i) => (
            <li key={file}>
              <button
                type="button"
                className={cx(styles.thumbBtn, i === active && styles.thumbActive)}
                tabIndex={i === active ? 0 : -1}
                aria-current={i === active ? "true" : undefined}
                aria-label={t(caption)}
                onClick={() => goTo(i)}
                data-testid={`${ROOT}--thumb-${i}`}
              >
                <img
                  className={cx(styles.thumbImg)}
                  src={`${base}shots/${file.replace(/\.jpg$/, "@360.jpg")}`}
                  width={360}
                  height={225}
                  loading="lazy"
                  decoding="async"
                  alt=""
                />
              </button>
            </li>
          ))}
        </ul>
      </div>

      <dialog
        className={cx(styles.dialog)}
        ref={dialogRef}
        aria-label={t("Screenshots")}
        onClose={() => {
          setOpen(false);
          openerRef.current?.focus();
        }}
        onClick={(event) => {
          if (event.target === dialogRef.current) dialogRef.current?.close();
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowRight") {
            event.preventDefault();
            step(1);
          } else if (event.key === "ArrowLeft") {
            event.preventDefault();
            step(-1);
          }
        }}
        data-testid={`${ROOT}--lightbox`}
      >
        <div className={cx(styles.lightbox)}>
          <button
            type="button"
            className={cx(styles.lbClose)}
            ref={closeRef}
            onClick={() => dialogRef.current?.close()}
            aria-label={t("Close")}
            data-testid={`${ROOT}--close`}
          >
            ×
          </button>
          <button
            type="button"
            className={cx(styles.lbArrow, styles.lbPrev)}
            onClick={() => step(-1)}
            disabled={active === 0}
            aria-label={t("Previous screenshot")}
            data-testid={`${ROOT}--lb-prev`}
          >
            ‹
          </button>
          <img
            className={cx(styles.lbImg)}
            data-testid={`${ROOT}--lb-img`}
            src={`${base}shots/${SHOTS[active][0]}`}
            width={1440}
            height={900}
            alt={t(SHOTS[active][1])}
          />
          <button
            type="button"
            className={cx(styles.lbArrow, styles.lbNext)}
            onClick={() => step(1)}
            disabled={active === LAST}
            aria-label={t("Next screenshot")}
            data-testid={`${ROOT}--lb-next`}
          >
            ›
          </button>
          <div className={cx(styles.lbMeta)}>
            <span className={cx(styles.counter)}>
              {active + 1} / {SHOTS.length}
            </span>
            <span>{t(SHOTS[active][1])}</span>
            <a
              className={cx(styles.lbLink)}
              href={`${base}shots/${SHOTS[active][0]}`}
              target="_blank"
              rel="noreferrer"
              data-testid={`${ROOT}--original`}
            >
              {t("Open original")}
            </a>
          </div>
        </div>
      </dialog>
    </Section>
  );
};
