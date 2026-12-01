import * as stylex from "@stylexjs/stylex";

export const styles = stylex.create({
  lead: {
    maxWidth: 760,
    margin: "0 0 18px",
    color: "var(--muted)",
  },
  button: {
    display: "inline-flex",
    alignItems: "center",
    gap: 8,
    padding: "11px 20px",
    borderRadius: 10,
    fontWeight: 700,
    color: "#ffffff",
    textDecoration: "none",
    backgroundColor: "var(--accent)",
    ":hover": { backgroundColor: "var(--accent-hover)" },
  },
  note: {
    margin: "12px 0 0",
    color: "var(--muted)",
    fontSize: 13,
  },
});
