import * as path from 'node:path';

// wdio-obsidian-service downloads Obsidian into this directory and reuses it
// across runs. Gitignored; see .gitignore.
const cacheDir = path.resolve('.obsidian-cache');

export const config: WebdriverIO.Config = {
	runner: 'local',
	framework: 'mocha',

	specs: ['./test/e2e/specs/**/*.e2e.ts'],

	// Per docs/specs/4_testing.md: only test the latest Obsidian version.
	capabilities: [
		{
			browserName: 'obsidian',
			'wdio:obsidianOptions': {
				appVersion: 'latest',
				installerVersion: 'latest',
				// The built plugin (manifest.json + main.js + styles.css), not the repo root.
				plugins: ['./dist'],
				// wdio-obsidian-service copies this fixture into a sandboxed temp vault
				// per run/reload, so the seed data here is never mutated.
				vault: 'test/e2e/vaults/kanban',
			},
		},
	],

	// Each instance is a whole Obsidian app. WDIO's default (100) starts one per spec
	// at once, which starves a CI runner: drags stop registering and layouts are
	// measured before they settle. CI sets WDIO_MAX_INSTANCES=2.
	maxInstances: Number(process.env.WDIO_MAX_INSTANCES ?? 4),

	services: ['obsidian'],
	// Wraps @wdio/spec-reporter but prints the Obsidian version instead of Chromium's.
	reporters: ['obsidian'],

	mochaOpts: {
		ui: 'bdd',
		timeout: 60 * 1000,
	},

	waitforInterval: 250,
	waitforTimeout: 5 * 1000,
	logLevel: 'warn',

	cacheDir,

	// Import describe/it/expect explicitly instead of relying on WDIO's injected globals.
	injectGlobals: false,

	// Obsidian opens at Electron's default 1024x800 whatever the screen size, which
	// leaves the column drags in column-reorder.e2e.ts little room. Resize it through
	// Electron, as wdio-obsidian-service does for mobile emulation. CI's xvfb screen
	// is 1920x1080. E2E_WINDOW_SIZE=1024x800 reproduces the old size.
	before: async function () {
		const { browser } = await import('@wdio/globals');
		const [width, height] = (process.env.E2E_WINDOW_SIZE ?? '1600x1000').split('x').map(Number);
		// window.electron is set up asynchronously; the hook can run before it exists.
		await browser.waitUntil(() => browser.execute(() => 'electron' in window), {
			timeout: 10000,
			interval: 100,
			timeoutMsg: 'window.electron never appeared; cannot resize the Obsidian window',
		});
		await browser.execute(
			(w, h) => {
				const { electron } = window as unknown as {
					electron: { remote: { getCurrentWindow(): { setContentSize(w: number, h: number): void } } };
				};
				electron.remote.getCurrentWindow().setContentSize(w, h);
			},
			width,
			height,
		);
		// Let the resize reach the renderer before any test measures the layout.
		await browser.waitUntil(() => browser.execute((w) => window.innerWidth === w, width), {
			timeout: 5000,
			interval: 100,
			timeoutMsg: `Obsidian window never became ${width}x${height}`,
		});
	},
};
