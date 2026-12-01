import * as stylex from "@stylexjs/stylex";

export const styles = stylex.create({
  skip: {
    position: "absolute",
    left: -9999,
    top: 8,
    zIndex: 100,
    padding: "8px 14px",
    borderRadius: 8,
    backgroundColor: "var(--accent)",
    color: "#ffffff",
    fontWeight: 700,
    textDecoration: "none",
    ":focus": { left: 16 },
  },
});
