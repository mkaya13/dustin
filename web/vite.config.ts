import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

// The page imports the SDK as `@mkaya13/stellar-dustin`, resolved to the repository's built ESM entry
// (../dist/index.js) and its declarations (tsconfig.json `paths`): the demo consumes the artifact
// an integrator installs, so scripts/check-browser-safe.mjs and this page test the same code, and
// the SDK's runtime dependency, @stellar/stellar-sdk, resolves from the root node_modules at the
// version the root lockfile pins; no `file:` dependency, whose install would pull the root's
// devDependencies into this folder (docs/web-demo.md, "Architecture"). Build the root first: the
// config refuses to start without the built entry and says so (E5-S1 review, W6); `vite preview`
// serves a finished build and is exempt.
const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const sdkEntry = fileURLToPath(new URL("../dist/index.js", import.meta.url));
const sdkDist = fileURLToPath(new URL("../dist/", import.meta.url));

// The Stellar Wallets Kit (story E6-S4) depends on @stellar/stellar-sdk too, so `npm ci` here
// installs a second copy of it in web/node_modules, which a page module would otherwise resolve
// first: the page's own imports of @stellar/stellar-sdk (src/address.ts, the demo sponsor's worker)
// are pinned to the root's copy, the one the SDK entry imports, so the bundle holds one copy at the
// root lockfile's version. The kit's wallet modules the page ships import none of it.
const stellarSdk = fileURLToPath(new URL("../node_modules/@stellar/stellar-sdk", import.meta.url));

/**
 * The page's Content-Security-Policy is the meta tag of index.html, written for the built page,
 * whose stylesheet is a <link>. The dev server injects CSS as inline <style> elements, which that
 * policy refuses, so `vite dev` alone adds 'unsafe-inline' to style-src; `vite build` and
 * `vite preview` keep the policy as written (E5-S1 review, W9).
 */
const devStyleCsp: Plugin = {
  name: "dustin-dev-csp",
  apply: "serve",
  transformIndexHtml(html) {
    return html.replace("style-src 'self';", "style-src 'self' 'unsafe-inline';");
  },
};

/** Marks a module of the execute panel's own copy of the SDK and its dependencies. */
const PANEL_COPY = "?dustin-panel";
const panelDir = fileURLToPath(new URL("./src/execute/", import.meta.url));
const withoutQuery = (id: string) => id.replace(/\?.*$/, "");

/**
 * The execute panel (src/execute/, story E6-S4) is a chunk loaded only when the reader opens it,
 * so that the plan-only page loads nothing new. The SDK entry is a single module, though, and a
 * bundler keeps one copy of a module: with the panel importing executeClose() from the same
 * module as the planner, every line the panel needs from the SDK and from @stellar/stellar-sdk
 * would land in the page's main chunk (measured on 2026-12-05: 551 kB instead of 179 kB). In
 * `vite build` this plugin gives the panel's files a copy of their own of every module they reach
 * in ../dist and node_modules (the same files under another module id), so the main chunk keeps
 * the planner only and the panel's chunk carries what closing needs. The page's own modules
 * outside src/execute/ stay shared. `vite dev` and the unit tests use one copy, which behaves the
 * same: the panel and the page exchange only plain data (plans, inputs) and errors, which
 * describeError() recognises by their shape, not by their class (src/plan.ts, isDustinError).
 */
const panelOwnCopy: Plugin = {
  name: "dustin-panel-own-copy",
  apply: "build",
  enforce: "pre",
  async resolveId(source, importer, options) {
    if (!importer || source.startsWith("\0") || importer.startsWith("\0")) return null;
    const fromPanel = importer.endsWith(PANEL_COPY) || withoutQuery(importer).startsWith(panelDir);
    if (!fromPanel) return null;
    const resolved = await this.resolve(source, withoutQuery(importer), {
      ...options,
      skipSelf: true,
    });
    if (!resolved || resolved.external || resolved.id.startsWith("\0")) return resolved;
    const id = withoutQuery(resolved.id);
    if (!id.startsWith(sdkDist) && !id.includes("/node_modules/")) return resolved;
    return { ...resolved, id: `${id}${PANEL_COPY}` };
  },
};

export default defineConfig(({ isPreview }) => {
  if (!isPreview && !existsSync(sdkEntry)) {
    throw new Error(
      'web/: the SDK\'s built entry ../dist/index.js is missing; run npm run build at the repository root first (docs/web-demo.md, "Run it locally").',
    );
  }
  return {
    // Relative asset paths, so the built page works from any directory or path prefix.
    base: "./",
    plugins: [devStyleCsp, panelOwnCopy],
    resolve: {
      alias: [
        { find: /^@mkaya13\/stellar-dustin$/, replacement: sdkEntry },
        { find: /^@stellar\/stellar-sdk$/, replacement: stellarSdk },
      ],
    },
    server: { fs: { allow: [repoRoot] } },
    // The demo sponsor's worker (src/execute/sponsor-worker.ts) is created with
    // `new Worker(new URL(...), { type: "module" })`: Vite emits it as a file of its own under
    // assets/, never as a blob: URL, so the policy's worker-src 'self' allows it.
    worker: { format: "es" },
    build: {
      target: "es2022",
      sourcemap: true,
      // The panel's chunk carries the executor, the transaction code of @stellar/stellar-sdk and
      // the wallet modules (about 660 kB, 160 kB gzipped on 2026-12-05); it loads only when the
      // reader opens the panel, so the warning is set above it rather than silenced.
      chunkSizeWarningLimit: 700,
    },
    test: {
      include: ["test/**/*.test.ts"],
      environment: "node",
      // The kit's ESM modules import CommonJS builds by name (@stellar/freighter-api), which Node
      // alone cannot resolve; inlined, Vite transforms them as it does for the page's bundle.
      server: { deps: { inline: ["@creit.tech/stellar-wallets-kit"] } },
    },
  };
});
