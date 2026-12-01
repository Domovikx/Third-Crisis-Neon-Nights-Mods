import * as stylex from "@stylexjs/stylex";

export const styles = stylex.create({
  header: {
    position: "sticky",
    top: 0,
    zIndex: 20,
    backgroundColor: "rgba(8, 10, 16, 0.88)",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: "var(--border)",
    backdropFilter: "blur(14px)",
  },
  inner: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 14,
    minHeight: 60,
    paddingTop: 8,
    paddingBottom: 8,
  },
  brand: {
    color: "var(--text)",
    fontWeight: 800,
    fontSize: 17,
    letterSpacing: "0.02em",
    textDecoration: "none",
  },
  nav: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 16,
    fontSize: 14,
  },
  link: {
    color: "var(--muted)",
    textDecoration: "none",
    ":hover": { color: "var(--text)" },
  },
  iconLink: {
    display: "inline-flex",
    alignItems: "center",
    color: "var(--muted)",
    ":hover": { color: "var(--text)" },
  },
});
