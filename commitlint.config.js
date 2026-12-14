export default {
  extends: ["@commitlint/config-conventional"],
  rules: {
    "scope-enum": [
      2,
      "always",
      [
        "typing",
        "learning",
        "research",
        "ml",
        "sync",
        "auth",
        "api",
        "mcp",
        "insights",
        "db",
        "ui",
        "docs",
        "ci",
        "deps",
        "repo",
      ],
    ],
    "header-max-length": [2, "always", 72],
  },
};
