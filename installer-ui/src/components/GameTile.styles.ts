import * as stylex from "@stylexjs/stylex";

export const styles = stylex.create({
  root: { display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-start" },
  shot: {
    width: "100%",
    maxWidth: 460,
    height: "auto",
    borderRadius: 6,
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
    fontSize: 12.5,
  },
});
