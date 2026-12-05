import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { viteFinal } from "@storybook/react-vite/preset";
import { createServer } from "vite";

const frontend = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// Accepted stable baselines for GHSA-cf2h-pxjq-68xw, GHSA-c859-jr93-m5j4,
// GHSA-qxr8-q827-836c and GHSA-c6wh-w8c3-cv3g. This is a regression guard,
// not a replacement for an up-to-date advisory scan. Check every nested copy.
for (const [name, minimum] of [
  ["minimatch", [11, 0, 8]],
  ["glob", [14, 0, 6]],
]) {
  test(`the locked graph keeps every ${name} copy at its accepted security baseline`, () => {
    const lock = JSON.parse(readFileSync(join(frontend, "package-lock.json"), "utf8"));
    for (const [path, entry] of Object.entries(lock.packages)) {
      if (path !== `node_modules/${name}` && !path.endsWith(`/node_modules/${name}`)) continue;
      assert.match(entry.version, /^\d+\.\d+\.\d+$/, `${path} must have a stable version`);
      const actual = entry.version.split(".").map(Number);
      const difference = actual.map((part, i) => part - minimum[i]).find((part) => part !== 0);
      assert.ok(
        difference === undefined || difference > 0,
        `${path}@${entry.version} is below the reviewed ${minimum.join(".")} baseline`,
      );
    }
  });
}

test("Storybook's TypeScript docgen retains props and exclusions beneath a literal brace path", async (t) => {
  const root = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "turva-docgen-{7,8}-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "src", "ignored"), { recursive: true });
  symlinkSync(join(frontend, "node_modules"), join(root, "node_modules"), "dir");
  writeFileSync(
    join(root, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        jsx: "react-jsx",
        target: "ES2022",
        module: "ESNext",
        skipLibCheck: true,
      },
      include: ["src/**/*.tsx"],
    }),
  );
  const source = `import type { ReactElement } from "react";
interface Props {
  /** Recorded evidence label. */
  label: string;
}
export function EvidenceLabel({ label }: Props): ReactElement {
  return <span>{label}</span>;
}
`;
  writeFileSync(join(root, "src", "EvidenceLabel.tsx"), source);
  writeFileSync(join(root, "src", "ignored", "Ignored.tsx"), source);
  const config = await viteFinal(
    {},
    {
      presets: {
        async apply(name, fallback) {
          if (name !== "typescript") return fallback;
          return {
            reactDocgen: "react-docgen-typescript",
            reactDocgenTypescriptOptions: {
              tsconfigPath: join(root, "tsconfig.json"),
              include: ["src/**/*.tsx"],
              exclude: ["**/ignored/**"],
            },
          };
        },
      },
    },
  );
  // Exercise the declared Storybook/Vite APIs, not a direct import of their
  // transitive plugin. The ordinary Storybook build may use the other parser.
  const server = await createServer({
    ...config,
    root,
    configFile: false,
    cacheDir: join(root, ".vite"),
    server: { middlewareMode: true, watch: null, hmr: false },
  });
  t.after(() => server.close());
  const included = await server.transformRequest("/src/EvidenceLabel.tsx");
  assert.ok(included);
  assert.match(included.code, /EvidenceLabel\.__docgenInfo\s*=/);
  assert.match(included.code, /Recorded evidence label\./);
  assert.match(included.code, /["']?required["']?\s*:\s*true/);
  const excluded = await server.transformRequest("/src/ignored/Ignored.tsx");
  assert.ok(excluded);
  assert.doesNotMatch(excluded.code, /__docgenInfo/);
});
