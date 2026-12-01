import * as stylex from "@stylexjs/stylex";

export const styles = stylex.create({
  lead: {
    maxWidth: 760,
    margin: "0 0 22px",
    color: "var(--muted)",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
    gap: 14,
  },
  shot: {
    margin: 0,
    backgroundColor: "var(--panel)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--border)",
    borderRadius: 14,
    overflow: "hidden",
  },
  img: {
    display: "block",
    width: "100%",
    height: "auto",
  },
  caption: {
    padding: "10px 14px",
    color: "var(--muted)",
    fontSize: 13,
  },
});
