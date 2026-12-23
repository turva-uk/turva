/**
 * The ban on drawing a message card by hand, in `eslint.config.js`, is
 * what keeps every card under the page's title. A test here fails if it is
 * loosened, as `MainLayout.test.tsx` does for page widths: ESLint is only
 * as strict as its config, and a config with no ban passes every commit.
 *
 * It reads the rule ESLint would apply to each file, from the repository's
 * own config, then runs that rule alone on sample imports. Linting the
 * samples with the whole config would need them to be real files, since
 * the config checks types.
 */

import path from "node:path";
import { ESLint, Linter } from "eslint";
import { describe, expect, it } from "vitest";

const FRONTEND = path.join(import.meta.dirname, "..");

/** The `no-restricted-imports` setting ESLint applies to a file at this path. */
async function banFor(file: string): Promise<Linter.RuleEntry> {
  const config = (await new ESLint({ cwd: FRONTEND }).calculateConfigForFile(file)) as
    Linter.Config | undefined;
  const rule = config?.rules?.["no-restricted-imports"];
  if (rule === undefined) throw new Error(`No no-restricted-imports rule for ${file}`);

  return rule;
}

/** The messages `no-restricted-imports` gives for this source at this path. */
async function refusals(file: string, source: string): Promise<string[]> {
  const rule = await banFor(file);
  const messages = new Linter({ configType: "flat" }).verify(
    source,
    [{ rules: { "no-restricted-imports": rule } }],
    { filename: "sample.js" },
  );

  return messages.map((message) => message.message);
}

const STATE_MESSAGE_IMPORTS = [
  'import StateMessage from "@/components/message-cards/StateMessage";',
  'import StateMessage from "../components/message-cards/StateMessage";',
  'import StateMessage from "../message-cards/StateMessage";',
];
const FORM_STATUS_CARD = 'import { FormStatusCard } from "@/components/form/Form/FormStatus";';

describe("the ban on drawing a message card by hand", () => {
  it.each(["src/pages/SamplePage.tsx", "src/components/safety/SampleCard.tsx"])(
    "refuses StateMessage, imported any way, in %s",
    async (file) => {
      for (const source of STATE_MESSAGE_IMPORTS) {
        const said = await refusals(file, source);

        expect(said, source).toHaveLength(1);
        expect(said[0]).toContain("Use PageStateMessage");
      }
    },
  );

  it.each(["src/pages/SamplePage.tsx", "src/components/safety/SampleCard.tsx"])(
    "refuses FormStatusCard but allows FormStatus in %s",
    async (file) => {
      const refused = await refusals(file, FORM_STATUS_CARD);
      expect(refused).toHaveLength(1);
      expect(refused[0]).toContain("Use FormStatus");

      const allowed = await refusals(
        file,
        'import FormStatus from "@/components/form/Form/FormStatus";',
      );
      expect(allowed).toEqual([]);
    },
  );

  it("allows both inside the page messages, which draw the cards under the title", async () => {
    const file = "src/components/page-message/PageStateMessage.tsx";

    for (const source of [...STATE_MESSAGE_IMPORTS, FORM_STATUS_CARD]) {
      expect(await refusals(file, source), source).toEqual([]);
    }
  });
});
