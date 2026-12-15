import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import storybook from "eslint-plugin-storybook";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", "node_modules", "coverage", "storybook-static"] },
  {
    files: ["**/*.{ts,tsx}"],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      // A floating promise is how a failed save becomes invisible: the
      // rejection goes to an unhandled handler and the interface carries on as
      // though it worked. In a tool where a half-saved hazard is a safety
      // concern, that is worth an error rather than a warning.
      "@typescript-eslint/no-floating-promises": "error",
      // A message uses one of Turva's own components, whose colours and
      // contrast are designed and tested in both schemes. Mantine's Alert
      // takes Mantine's own colour names, which are neither.
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@mantine/core",
              importNames: ["Alert"],
              message:
                "Use GuidanceNote, StateMessage, FieldNotice or StatusLine from @/components/message-cards, FormStatus, or ErrorMessage.",
            },
          ],
        },
      ],
    },
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  ...storybook.configs["flat/recommended"],
);
