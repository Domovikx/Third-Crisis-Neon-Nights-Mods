import * as stylex from "@stylexjs/stylex";

export const styles = stylex.create({
  title: {
    fontSize: 15,
    fontWeight: 700,
    marginTop: 0,
    marginRight: 0,
    marginBottom: 0,
    marginLeft: 0,
  },
  message: {
    marginTop: 0,
    marginRight: 0,
    marginBottom: 0,
    marginLeft: 0,
    fontSize: 13.5,
    overflowWrap: "break-word",
  },
  hint: {
    marginTop: 0,
    marginRight: 0,
    marginBottom: 0,
    marginLeft: 0,
    color: "var(--muted)",
    fontSize: 13,
    overflowWrap: "break-word",
  },
  actions: {
    display: "flex",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    columnGap: 10,
    rowGap: 8,
  },
  code: {
    marginTop: 0,
    marginRight: 0,
    marginBottom: 0,
    marginLeft: 0,
    fontFamily: '"Cascadia Mono", Consolas, monospace',
    fontSize: 12,
    color: "var(--muted)",
    wordBreak: "break-all",
  },
});
