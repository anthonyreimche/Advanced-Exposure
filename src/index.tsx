// Advanced Exposure, a Safelight extension (GPL-3.0-or-later): exposure ahead
// of the tone mapping, with Contrast, Highlights, Shadows, Whites, Blacks and
// Highlight compression, then a linear Black level and Midtones; meters,
// per-slider auto and a clipping view (docs/SPEC.md). It runs on its own, or
// beside Basic, ahead of Basic's tone block. Registers the exposure stage (at
// the tone anchor), the tone stage, the clipping view, the Develop panel
// (which also edits a mask's Black level and Midtones) and Preferences ▸
// Advanced Exposure.

import { EXPOSURE_KEYS, EXT_ID, TONE_KEYS, exposureKey, resetPatch, toneKey } from "./params";
import { AdvancedExposurePanel } from "./Panel";
import { initRuntime } from "./rt";
import type { SafelightAPI } from "./safelight";
import { SETTINGS } from "./settings";
import { EXPOSURE_LABELS, TONE_LABELS, exposureStage, thresholdStage, toneStage } from "./stage";

export const PANEL_ID = `${EXT_ID}.panel`;

/** The values a reset puts back, by the names their sliders carry. */
const resetDetail = (patch: Readonly<Record<string, number>>): string =>
  [
    ...EXPOSURE_KEYS.filter((k) => exposureKey(k) in patch).map((k) => EXPOSURE_LABELS[k]),
    ...TONE_KEYS.filter((k) => toneKey(k) in patch).map((k) => TONE_LABELS[k]),
  ].join(" · ");

export function activate(host: SafelightAPI): void {
  initRuntime(host);
  host.registerProcessingStage(exposureStage());
  host.registerProcessingStage(toneStage());
  host.registerProcessingStage(thresholdStage());
  host.registerPanel({
    id: PANEL_ID,
    title: "Advanced Exposure",
    component: AdvancedExposurePanel,
    defaultDock: { module: "develop", direction: "right", width: 280 },
    modules: ["develop"],
    onReset: () => {
      const dev = host.stores.useDevelopStore.getState();
      const patch = resetPatch(dev.paramBag);
      if (Object.keys(patch).length === 0) return;
      dev.setDynParams(patch);
      void dev.commitEdit("Advanced Exposure reset", { detail: resetDetail(patch) });
    },
    mask: { component: AdvancedExposurePanel, owns: TONE_KEYS.map(toneKey) },
  });
  host.registerSettings(SETTINGS);
}
