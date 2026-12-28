import { defineConfig, globalIgnores } from "eslint/config";
import obsidianmd from "eslint-plugin-obsidianmd";

export default defineConfig([
  globalIgnores(["main.js", "esbuild.config.mjs"]),
  ...obsidianmd.configs.recommended,
  {
    languageOptions: {
      parserOptions: {
        projectService: {
          allowDefaultProject: ["eslint.config.mjs"],
        },
      },
    },
  },
  {
    // The script of the site runs in a plain browser, where nothing of Obsidian exists: no popout
    // windows, no `activeDocument`, no `createEl`, no `instanceOf`. These rules ask for them. The review of the
    // community directory runs them all the same, and tells of them as warnings.
    files: ["src/viewer/**", "src/pdf/**"],
    rules: {
      "obsidianmd/prefer-active-doc": "off",
      "obsidianmd/prefer-create-el": "off",
      "obsidianmd/prefer-instanceof": "off",
      // `requestUrl` is of Obsidian as well: the site reads its own pictures with what a browser has
      "no-restricted-globals": "off",
    },
  },
  {
    // `describe` and `it` of node:test return promises that the test runner takes care of
    files: ["**/*.test.ts", "test/e2e.ts"],
    rules: {
      "@typescript-eslint/no-floating-promises": "off",
    },
  },
]);
