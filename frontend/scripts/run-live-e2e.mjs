import { resolve } from "node:path";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, {
  alias: {
    "@": resolve(process.cwd(), "src"),
  },
});

const mod = await jiti.import("./live-e2e.ts");
try {
  await mod.main();
} catch (error) {
  console.error(mod.redactSecrets(error instanceof Error ? error.message : String(error)));
  process.exitCode = 1;
}
