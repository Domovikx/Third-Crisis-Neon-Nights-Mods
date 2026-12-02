import * as stylex from "@stylexjs/stylex";

export const styles = stylex.create({
  title: {
    fontSize: "calc(14px * var(--cjk-scale))",
    fontWeight: 700,
    marginTop: 0,
    marginRight: 0,
    marginBottom: 0,
    marginLeft: 0,
  },
  list: {
    marginTop: 0,
    marginRight: 0,
    marginBottom: 0,
    marginLeft: 0,
    paddingLeft: 18,
    display: "flex",
    flexDirection: "column",
    gap: 5,
    color: "var(--muted)",
    fontSize: "calc(12.5px * var(--cjk-scale))",
    lineHeight: 1.45,
    overflowWrap: "break-word",
  },
});
