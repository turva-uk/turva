import assert from "node:assert/strict";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";

// Canaries for the lint rules that keep one leave-page process (TH-013).
// Each way of adding a second leave guard, or a second unload warning,
// must fail lint everywhere but `src/components/warnings/`.

const frontend = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const eslint = new ESLint({ cwd: frontend });
const RULE_MESSAGE = /useDirtyFormNavigation/;

const SECOND_GUARDS = {
  "react-router's useBlocker":
    'import { useBlocker } from "react-router";\nexport const x = useBlocker;\n',
  "react-router's unstable_usePrompt":
    'import { unstable_usePrompt } from "react-router";\nexport const x = unstable_usePrompt;\n',
  "react-router's useBeforeUnload":
    'import { useBeforeUnload } from "react-router";\nexport const x = useBeforeUnload;\n',
  "a beforeunload listener": 'window.addEventListener("beforeunload", () => undefined);\n',
  "a beforeunload listener named in a template literal":
    "window.addEventListener(`beforeunload`, () => undefined);\n",
  "an onbeforeunload handler": "window.onbeforeunload = () => undefined;\n",
};

// Type-aware rules need a file the TypeScript project knows, so each probe is
// checked in place of a real file's text. Nothing is written to disk.
const ON_A_PAGE = "src/pages/LoginPage.tsx";
const IN_THE_PROCESS = "src/components/warnings/messages.ts";

/** The messages ESLint gives *code* as if it were the file at *path*. */
async function leaveGuardMessages(code, path) {
  const [result] = await eslint.lintText(code, { filePath: join(frontend, path) });

  const parsing = result.messages.filter((message) => message.fatal);
  assert.deepEqual(parsing, [], "the probe must parse, or it proves nothing");

  return result.messages.filter((message) => RULE_MESSAGE.test(message.message));
}

for (const [name, code] of Object.entries(SECOND_GUARDS)) {
  test(`lint refuses ${name} on a page`, async () => {
    const messages = await leaveGuardMessages(code, ON_A_PAGE);

    assert.equal(messages.length, 1, `expected one leave-guard error for ${name}`);
  });

  test(`lint allows ${name} in the one leave-page process`, async () => {
    const messages = await leaveGuardMessages(code, IN_THE_PROCESS);

    assert.deepEqual(messages, []);
  });
}
