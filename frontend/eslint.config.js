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
    "Use GuidanceNote, FieldNotice or StatusLine from @/components/message-cards, PageStateMessage, FormStatus, or ErrorMessage.",
};

// Every hint shown on hover is AppTooltip, which takes the theme's surface,
// text colour and 19px text, and opens on keyboard focus too. Mantine's own
// Tooltip is only the part AppTooltip wraps.
const NO_MANTINE_TOOLTIP = {
  name: "@mantine/core",
  importNames: ["Tooltip"],
  message: "Use AppTooltip from @/components/tooltip, the one tooltip.",
};

// Every pop-up is PopUpModal, which marks its content as inside a pop-up,
// so a PageStateMessage there fails a test rather than drawing its card
// under the page's title, behind the pop-up.
const NO_MANTINE_MODAL = {
  name: "@mantine/core",
  importNames: ["Modal"],
  message:
    "Use PopUpModal from @/components/page-message, which marks what is inside a pop-up.",
};

// A message card shows directly under the page's title, wherever it is
// written: PageStateMessage draws the state card there, and FormStatus
// draws its own. Only those two may draw either card itself.
const NO_MESSAGE_CARD = [
  {
    regex: "message-cards/StateMessage$",
    message:
      "Use PageStateMessage from @/components/page-message, which shows the card under the page's title.",
  },
  {
    regex: "form/Form/FormStatus$",
    importNames: ["FormStatusCard"],
    message:
      "Use FormStatus from @/components/form/Form, which shows the card under the page's title.",
  },
];

// The browser's own tooltip, from a `title` attribute, has neither the
// theme's look nor keyboard focus. It is caught on a plain HTML element,
// except an iframe, which needs its title as its name for a screen reader,
// and on the Mantine and Turva parts that hand `title` to the browser.
const HOVER_HINT_MESSAGE =
  "A hint on hover uses AppTooltip from @/components/tooltip, not the browser's title tooltip.";

const NO_BROWSER_TOOLTIP = [
  {
    selector:
      "JSXOpeningElement[name.name=/^[a-z]/]:not([name.name='iframe']) > JSXAttribute[name.name='title']",
    message: HOVER_HINT_MESSAGE,
  },
  {
    selector:
      "JSXOpeningElement[name.name=/^(ActionIcon|Anchor|Badge|BodyText|BodyTextBold|BodyTextInline|Box|Button|Text|UnstyledButton)$/] > JSXAttribute[name.name='title']",
    message: HOVER_HINT_MESSAGE,
  },
  {
    selector:
      "JSXOpeningElement[name.object.name='RichTextEditor'] > JSXAttribute[name.name='title']",
    message: HOVER_HINT_MESSAGE,
  },
];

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
      // Only Turva's own tooltip and pop-up too, and no message card drawn
      // anywhere but under the page's title.
      "no-restricted-imports": [
        "error",
        {
          paths: [
            NO_MANTINE_ALERT,
            NO_SECOND_LEAVE_GUARD,
            NO_MANTINE_TOOLTIP,
            NO_MANTINE_MODAL,
          ],
          patterns: NO_MESSAGE_CARD,
        },
      ],
      // The same for the browser's own warning on a reload, a typed address
      // or closing the tab, and for the browser's own tooltip.
      "no-restricted-syntax": ["error", ...NO_SECOND_UNLOAD_WARNING, ...NO_BROWSER_TOOLTIP],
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
      "no-restricted-imports": [
        "error",
        {
          paths: [NO_MANTINE_ALERT, NO_MANTINE_TOOLTIP, NO_MANTINE_MODAL],
          patterns: NO_MESSAGE_CARD,
        },
      ],
      "no-restricted-syntax": ["error", ...NO_BROWSER_TOOLTIP],
    },
  },
  {
    // The one tooltip, which wraps Mantine's.
    files: ["src/components/tooltip/AppTooltip.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [NO_MANTINE_ALERT, NO_SECOND_LEAVE_GUARD, NO_MANTINE_MODAL],
          patterns: NO_MESSAGE_CARD,
        },
      ],
    },
  },
  {
    // The one pop-up, which wraps Mantine's.
    files: ["src/components/page-message/InPopUp.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        { paths: [NO_MANTINE_ALERT, NO_SECOND_LEAVE_GUARD, NO_MANTINE_TOOLTIP] },
      ],
    },
  },
  {
    // The page's messages, which draw the cards under the title, and the
    // cards themselves, with their stories and tests.
    files: [
      "src/components/page-message/**/*.{ts,tsx}",
      "src/components/message-cards/**/*.{ts,tsx}",
    ],
    ignores: ["src/components/page-message/InPopUp.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            NO_MANTINE_ALERT,
            NO_SECOND_LEAVE_GUARD,
            NO_MANTINE_TOOLTIP,
            NO_MANTINE_MODAL,
          ],
        },
      ],
    },
  },
  ...storybook.configs["flat/recommended"],
);
