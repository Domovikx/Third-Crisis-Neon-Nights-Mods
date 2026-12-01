import * as stylex from "@stylexjs/stylex";

export const styles = stylex.create({
  list: {
    display: "flex",
    flexDirection: "column",
    gap: 10,
    maxWidth: 900,
  },
  item: {
    backgroundColor: "var(--panel)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--border)",
    borderRadius: 12,
    padding: "14px 16px",
  },
  question: {
    cursor: "pointer",
    fontWeight: 600,
  },
  answer: {
    margin: "10px 0 0",
    color: "var(--muted)",
    fontSize: 15,
  },
});
