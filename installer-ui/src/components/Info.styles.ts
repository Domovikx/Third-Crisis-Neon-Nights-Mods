import * as stylex from "@stylexjs/stylex";

export const styles = stylex.create({
  block: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: "var(--border)",
    paddingTop: 12,
  },
  title: {
    fontSize: "calc(13px * var(--cjk-scale))",
    fontWeight: 700,
    marginTop: 0,
    marginRight: 0,
    marginBottom: 0,
    marginLeft: 0,
  },
  head: {
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
    columnGap: 12,
    flexWrap: "wrap",
  },
  action: { display: "inline-flex" },
  rows: { display: "flex", flexDirection: "column" },
});
