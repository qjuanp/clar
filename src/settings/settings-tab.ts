import {
	Notice,
	PluginSettingTab,
	type App,
	type Setting,
	type SettingDefinitionGroup,
	type SettingDefinitionItem,
} from 'obsidian';
import type ClarPlugin from '../main';
import {
	applyTimeframeChange,
	formatTimeframe,
	TIME_UNIT_LABELS,
	TIME_UNIT_MAX,
	TIME_UNITS,
	type Timeframe,
	type TimeframeKey,
	type TimeUnit,
} from './settings-model';

interface AgeSectionLabels {
	heading: string;
	toggleName: string;
	toggleDesc: string;
	timeframeName: string;
}

const SECTION_LABELS: Record<TimeframeKey, AgeSectionLabels> = {
	recentCards: {
		heading: 'Recent cards',
		toggleName: 'Identify recent cards',
		toggleDesc: 'Show an icon on cards whose note was created within the timeframe.',
		timeframeName: 'Recent timeframe',
	},
	staleCards: {
		heading: 'Stale cards',
		toggleName: 'Identify stale cards',
		toggleDesc: "Show an icon on cards whose note hasn't been updated for longer than the timeframe.",
		timeframeName: 'Stale timeframe',
	},
};

/**
 * Settings → Clár (spec 10). UI only: every value goes through the pure
 * `settings-model.ts` (clamping, golden rule) and is saved with
 * `ClarPlugin.updateSettings()`, which also re-renders open boards.
 *
 * Declarative (`getSettingDefinitions()`, Obsidian 1.13+) so the settings show
 * up in Obsidian's settings search. Each row still builds its own controls in a
 * `render` callback, because the timeframe row pairs a number with a unit and
 * goes through the golden rule; `update()` re-renders after a change.
 */
export class ClarSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private readonly plugin: ClarPlugin,
	) {
		super(app, plugin);
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [this.ageSection('recentCards'), this.ageSection('staleCards')];
	}

	private ageSection(key: TimeframeKey): SettingDefinitionGroup {
		const labels = SECTION_LABELS[key];
		return {
			type: 'group',
			heading: labels.heading,
			items: [
				{
					name: labels.toggleName,
					desc: labels.toggleDesc,
					render: (setting) => {
						setting.addToggle((toggle) =>
							toggle.setValue(this.plugin.settings[key].enabled).onChange(async (enabled) => {
								const settings = this.plugin.settings;
								await this.plugin.updateSettings({ ...settings, [key]: { ...settings[key], enabled } });
								this.update();
							}),
						);
					},
				},
				{
					name: labels.timeframeName,
					visible: () => this.plugin.settings[key].enabled,
					render: (setting) => this.renderTimeframe(setting, key),
				},
			],
		};
	}

	private renderTimeframe(setting: Setting, key: TimeframeKey): void {
		const { amount, unit } = this.plugin.settings[key].timeframe;
		setting
			.setDesc(`Between 1 and ${TIME_UNIT_MAX[unit]} ${unit}.`)
			.addText((text) => {
				text.inputEl.type = 'number';
				text.inputEl.min = '1';
				text.inputEl.max = String(TIME_UNIT_MAX[unit]);
				text.inputEl.step = '1';
				text.setValue(String(amount));
				// Commit on `change` (blur / Enter), not on every keystroke:
				// `update()` rebuilds the tab and would steal focus mid-typing.
				text.inputEl.addEventListener('change', () => {
					void this.commit(key, { amount: Number(text.inputEl.value), unit });
				});
			})
			.addDropdown((dropdown) => {
				for (const option of TIME_UNITS) {
					dropdown.addOption(option, TIME_UNIT_LABELS[option]);
				}
				dropdown.setValue(unit).onChange(async (value) => {
					await this.commit(key, { amount, unit: value as TimeUnit });
				});
			});
		setting.settingEl.addClass(`clar-setting-${key}-timeframe`);
	}

	private async commit(key: TimeframeKey, next: Timeframe): Promise<void> {
		const result = applyTimeframeChange(this.plugin.settings, key, next);
		await this.plugin.updateSettings(result.settings);
		if (result.adjusted === 'recentCards') {
			new Notice(
				`Recent timeframe lowered to ${formatTimeframe(result.settings.recentCards.timeframe)} so recent cards are never stale.`,
			);
		} else if (result.adjusted === 'staleCards') {
			new Notice(
				`Stale timeframe raised to ${formatTimeframe(result.settings.staleCards.timeframe)} so recent cards are never stale.`,
			);
		}
		this.update();
	}
}
