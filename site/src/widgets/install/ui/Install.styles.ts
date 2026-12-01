import * as stylex from "@stylexjs/stylex";

export const styles = stylex.create({
  lead: {
    maxWidth: 760,
    margin: "0 0 22px",
    color: "var(--muted)",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
    gap: 14,
  },
  card: {
    backgroundColor: "var(--panel)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--border)",
    borderRadius: 14,
    padding: "18px",
  },
  cardTitle: {
    margin: "0 0 8px",
    fontSize: 17,
  },
  text: {
    margin: 0,
    color: "var(--muted)",
    fontSize: 15,
  },
  link: {
    display: "inline-block",
    marginTop: 10,
    fontSize: 14,
    fontWeight: 600,
  },
  subhead: {
    margin: "28px 0 10px",
    fontSize: 18,
  },
  steps: {
    margin: 0,
    paddingLeft: 22,
    color: "var(--muted)",
    lineHeight: 1.8,
  },
  tree: {
    margin: 0,
    padding: 16,
    backgroundColor: "var(--panel)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--border)",
    borderRadius: 12,
    color: "var(--muted)",
    fontSize: 13,
    lineHeight: 1.7,
    overflowX: "auto",
  },
  note: {
    margin: "10px 0 0",
    color: "var(--muted)",
    fontSize: 13,
  },
  two: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
    gap: 14,
    marginTop: 22,
  },
  callout: {
    marginTop: 22,
    backgroundColor: "var(--panel)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--border)",
    borderRadius: 14,
    padding: "18px",
  },
});
