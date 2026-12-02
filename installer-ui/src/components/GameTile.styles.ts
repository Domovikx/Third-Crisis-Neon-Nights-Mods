import * as stylex from "@stylexjs/stylex";

export const styles = stylex.create({
  root: { display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-start" },
  shot: {
    width: "100%",
    maxWidth: 420,
    height: "auto",
    borderRadius: 2,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--border)",
    display: "block",
  },
  note: {
    marginTop: 0,
    marginRight: 0,
    marginBottom: 0,
    marginLeft: 0,
    color: "var(--muted)",
    fontSize: "calc(12.5px * var(--cjk-scale))",
  },
});
