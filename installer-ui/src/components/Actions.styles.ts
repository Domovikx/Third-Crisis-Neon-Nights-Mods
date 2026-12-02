import * as stylex from "@stylexjs/stylex";

export const styles = stylex.create({
  root: { display: "flex", flexDirection: "column", gap: 8 },
  row: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "flex-start",
    columnGap: 10,
    rowGap: 8,
  },
  reasons: {
    marginTop: 0,
    marginRight: 0,
    marginBottom: 0,
    marginLeft: 0,
    textAlign: "left",
    color: "var(--muted)",
    fontSize: 12.5,
    overflowWrap: "break-word",
  },
});
