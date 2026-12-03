import * as stylex from "@stylexjs/stylex";

export const styles = stylex.create({
  footer: {
    marginTop: 48,
    padding: "36px 0 40px",
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: "var(--border)",
    backgroundColor: "var(--panel)",
  },
  title: {
    margin: "0 0 8px",
    fontSize: 18,
  },
  text: {
    maxWidth: 900,
    margin: "0 0 22px",
    color: "var(--muted)",
    fontSize: 14,
  },
  links: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 430px), 1fr))",
    gap: 12,
    margin: "0 0 22px",
    padding: 0,
    listStyle: "none",
  },
  item: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  link: {
    display: "inline-flex",
    alignItems: "center",
    gap: 8,
    fontWeight: 600,
  },
  note: {
    color: "var(--muted)",
    fontSize: 13,
  },
  built: {
    margin: 0,
    color: "var(--muted)",
    fontSize: 13,
  },
});
