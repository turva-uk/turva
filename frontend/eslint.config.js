import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import storybook from "eslint-plugin-storybook";
import globals from "globals";
import tseslint from "typescript-eslint";

// A message uses one of Turva's own components, whose colours and
// contrast are designed and tested in both schemes. Mantine's Alert
// takes Mantine's own colour names, which are neither.
const NO_MANTINE_ALERT = {
  name: "@mantine/core",
  importNames: ["Alert"],
  message:
    "Use GuidanceNote, StateMessage, FieldNotice or StatusLine from @/components/message-cards, FormStatus, or ErrorMessage.",
};

// Every page warns before unsaved work is lost through one process (TH-013),
// so a fix or a change of wording happens once. A second guard is how two
// copies came to disagree before.
const LEAVE_GUARD_MESSAGE =
  "Guard unsaved work with useDirtyFormNavigation from @/components/warnings, the one leave-page process (TH-013).";

const NO_SECOND_LEAVE_GUARD = {
  name: "react-router",
  importNames: ["useBlocker", "unstable_usePrompt", "useBeforeUnload"],
  message: LEAVE_GUARD_MESSAGE,
};

// The event's name as a string or a template literal, and the handler
// property, are all the same warning.
const NO_SECOND_UNLOAD_WARNING = [
  {
    selector:
      "CallExpression[callee.property.name='addEventListener'][arguments.0.value='beforeunload']",
    message: LEAVE_GUARD_MESSAGE,
  },
  {
    selector:
      "CallExpression[callee.property.name='addEventListener'] > TemplateLiteral.arguments:first-child[quasis.0.value.cooked='beforeunload']",
    message: LEAVE_GUARD_MESSAGE,
  },
  {
    selector: "AssignmentExpression > MemberExpression.left[property.name='onbeforeunload']",
    message: LEAVE_GUARD_MESSAGE,
  },
];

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
      // Only Turva's own message components, and only the one leave guard.
      "no-restricted-imports": ["error", { paths: [NO_MANTINE_ALERT, NO_SECOND_LEAVE_GUARD] }],
      // The same for the browser's own warning on a reload, a typed address
      // or closing the tab.
      "no-restricted-syntax": ["error", ...NO_SECOND_UNLOAD_WARNING],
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
  {
    // The one leave-page process lives here, and may use what it guards with.
    files: ["src/components/warnings/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", { paths: [NO_MANTINE_ALERT] }],
      "no-restricted-syntax": "off",
    },
  },
  ...storybook.configs["flat/recommended"],
);
