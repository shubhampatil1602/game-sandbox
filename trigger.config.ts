import { additionalFiles } from "@trigger.dev/build/extensions/core";
import type { BuildExtension } from "@trigger.dev/build";
import { defineConfig } from "@trigger.dev/sdk";
import { readFileSync } from "node:fs";

// The Daytona SDK loads form-data, tar, tinyglobby, etc. with a runtime
// createRequire the bundler can't see, so bundled into a deployed worker they
// are missing ("Module "form-data" is not available"). Installed as a real
// dependency instead, its whole dependency tree comes with it.
// build.external can't do this: the CLI reads the name from the nearest
// package.json, which for this SDK is the nameless dist/cjs/package.json, so it
// silently bundles it anyway.
function daytonaSdkExternal(): BuildExtension {
  const { version } = JSON.parse(
    readFileSync("node_modules/@daytona/sdk/package.json", "utf8"),
  ) as { version: string };
  return {
    name: "daytona-sdk-external",
    onBuildStart(context) {
      if (context.target !== "deploy") return;
      context.registerPlugin({
        name: "daytona-sdk-external",
        setup(build) {
          build.onResolve({ filter: /^@daytona\/sdk(\/.*)?$/ }, (args) => ({
            path: args.path,
            external: true,
          }));
        },
      });
      context.addLayer({
        id: "daytona-sdk",
        dependencies: { "@daytona/sdk": version },
      });
    },
  };
}

export default defineConfig({
  project: "proj_tqpizhfpjtrihiyahmrk",
  runtime: "node-24",
  logLevel: "log",
  // The max compute seconds a task is allowed to run. If the task run exceeds this duration, it will be stopped.
  // You can override this on an individual task.
  // See https://trigger.dev/docs/runs/max-duration
  maxDuration: 3600,
  retries: {
    enabledInDev: true,
    default: {
      maxAttempts: 3,
      minTimeoutInMs: 1000,
      maxTimeoutInMs: 10000,
      factor: 2,
      randomize: true,
    },
  },
  dirs: ["trigger"],
  build: {
    extensions: [
      daytonaSdkExternal(),
      // Read with fs when seeding a sandbox (lib/daytona/utils.ts), never
      // imported, so the bundler would leave it out.
      additionalFiles({ files: ["lib/games/runtime/**"] }),
    ],
  },
});
