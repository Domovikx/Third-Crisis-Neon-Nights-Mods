import * as stylex from "@stylexjs/stylex";

export const styles = stylex.create({
  lead: {
    maxWidth: 760,
    margin: "0 0 22px",
    color: "var(--muted)",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
    gap: 14,
  },
  card: {
    backgroundColor: "var(--panel)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--border)",
    borderRadius: 14,
    padding: "18px 18px 20px",
  },
  cardTitle: {
    margin: "0 0 8px",
    fontSize: 17,
  },
  cardText: {
    margin: 0,
    color: "var(--muted)",
    fontSize: 15,
  },
});
