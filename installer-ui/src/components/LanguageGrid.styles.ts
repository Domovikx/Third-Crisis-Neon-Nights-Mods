import * as stylex from "@stylexjs/stylex";

export const styles = stylex.create({
  grid: {
    display: "flex",
    flexWrap: "wrap",
    columnGap: 8,
    rowGap: 8,
  },
  chip: {
    appearance: "none",
    display: "inline-flex",
    alignItems: "center",
    gap: 7,
    paddingTop: 5,
    paddingBottom: 5,
    paddingLeft: 11,
    paddingRight: 11,
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--border)",
    backgroundColor: "var(--panel-2)",
    color: "var(--text)",
    fontSize: 13,
    lineHeight: 1.3,
    cursor: "pointer",
    ":hover": { borderColor: "var(--accent)" },
    ":focus-visible": {
      outlineWidth: 2,
      outlineStyle: "solid",
      outlineColor: "var(--accent)",
      outlineOffset: 2,
    },
    ":disabled": { color: "var(--muted)", cursor: "not-allowed" },
  },
  chipSelected: {
    borderColor: "var(--accent)",
    backgroundColor: "rgba(107, 116, 246, 0.14)",
  },
  flag: {
    width: 18,
    height: 18,
    borderRadius: 999,
    display: "block",
    flexShrink: 0,
  },
  check: { display: "inline-flex", color: "var(--accent)" },
});
