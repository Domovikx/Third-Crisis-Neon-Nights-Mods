import * as stylex from "@stylexjs/stylex";

export const styles = stylex.create({
  wrap: {
    padding: "26px 20px",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: "var(--border)",
    backgroundColor: "var(--panel)",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
    gap: 16,
    textAlign: "center",
  },
  item: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  value: {
    fontSize: "clamp(22px, 3vw, 30px)",
    fontWeight: 800,
    letterSpacing: "-0.01em",
  },
  label: {
    color: "var(--muted)",
    fontSize: 13,
  },
});
