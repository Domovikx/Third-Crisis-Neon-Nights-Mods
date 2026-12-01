import * as stylex from "@stylexjs/stylex";

const marquee = stylex.keyframes({
  from: { transform: "translateX(0)" },
  to: { transform: "translateX(-50%)" },
});

export const styles = stylex.create({
  lead: {
    maxWidth: 760,
    margin: "0 0 22px",
    color: "var(--muted)",
  },
  viewport: {
    overflow: "hidden",
    maskImage: "linear-gradient(90deg, transparent, #000 4%, #000 96%, transparent)",
    WebkitMaskImage: "linear-gradient(90deg, transparent, #000 4%, #000 96%, transparent)",
    "@media (prefers-reduced-motion: reduce)": {
      overflowX: "auto",
    },
  },
  track: {
    display: "flex",
    width: "max-content",
    animationName: marquee,
    animationDuration: "70s",
    animationTimingFunction: "linear",
    animationIterationCount: "infinite",
    ":hover": { animationPlayState: "paused" },
    ":focus-within": { animationPlayState: "paused" },
    "@media (prefers-reduced-motion: reduce)": {
      animationName: "none",
    },
  },
  group: {
    display: "flex",
    gap: 14,
    paddingRight: 14,
  },
  slide: {
    width: 420,
    flexShrink: 0,
    margin: 0,
    backgroundColor: "var(--panel)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--border)",
    borderRadius: 14,
    overflow: "hidden",
    "@media (max-width: 640px)": {
      width: 280,
    },
  },
  img: {
    display: "block",
    width: "100%",
    height: "auto",
    aspectRatio: "16 / 9",
    objectFit: "cover",
  },
  caption: {
    padding: "9px 12px",
    color: "var(--muted)",
    fontSize: 13,
  },
});
