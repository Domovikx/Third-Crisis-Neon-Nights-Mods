import * as stylex from "@stylexjs/stylex";

export const styles = stylex.create({
  lead: {
    maxWidth: 760,
    margin: "0 0 22px",
    color: "var(--muted)",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
    gap: 12,
    margin: 0,
    padding: 0,
    listStyle: "none",
  },
  card: {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    gap: 6,
    backgroundColor: "var(--panel)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--border)",
    borderRadius: 12,
    padding: "14px 16px",
  },
  primary: {
    borderColor: "rgba(255, 47, 122, 0.55)",
  },
  tag: {
    position: "absolute",
    top: 10,
    right: 12,
    color: "var(--accent-fg)",
    fontSize: 11,
    letterSpacing: "0.06em",
    textTransform: "uppercase",
  },
  name: {
    fontSize: 18,
    fontWeight: 600,
  },
  meta: {
    color: "var(--muted)",
    fontSize: 13,
  },
  code: {
    color: "var(--accent-fg)",
    fontWeight: 700,
    letterSpacing: "0.04em",
  },
  bar: {
    display: "block",
    height: 4,
    marginTop: 4,
    borderRadius: 999,
    backgroundColor: "var(--panel-2)",
    overflow: "hidden",
  },
  barFill: {
    display: "block",
    height: "100%",
    backgroundColor: "var(--accent)",
  },
  source: {
    margin: "18px 0 0",
    color: "var(--muted)",
    fontSize: 14,
  },
});
