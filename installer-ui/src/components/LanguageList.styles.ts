import * as stylex from "@stylexjs/stylex";

export const styles = stylex.create({
  grid: {
    display: "flex",
    flexWrap: "wrap",
    columnGap: 8,
    rowGap: 8,
  },
  chip: {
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
  },
  flag: {
    width: 18,
    height: 18,
    borderRadius: 999,
    display: "block",
    flexShrink: 0,
  },
});
