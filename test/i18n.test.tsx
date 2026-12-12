// Advanced Exposure in the interface's language (Safelight 3.2.11, #326). Its
// text is keyed by the English: the panel and its notices read it through
// api.i18n, and what it registers (the panel's title, Preferences ▸ Advanced
// Exposure) Safelight translates under the same keys. Every locale file
// translates every key the extension shows.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MESSAGES, undoCameraEc } from "../src/auto";
import { activate } from "../src/index";
import { AdvancedExposurePanel } from "../src/Panel";
import { React } from "../src/rt";
import { KEYS } from "../src/settings";
import manifest from "../safelight.json";
import { fakeApi, type RigOptions } from "./support/fake-api";

const LOCALES = join(dirname(fileURLToPath(import.meta.url)), "..", "locales");
const locale = (code: string): Record<string, string> =>
  JSON.parse(readFileSync(join(LOCALES, `${code}.json`), "utf8"));
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

afterEach(cleanup);

/** Every key the panel asks for while drawn with `options`, Auto pressed in
 *  Spot weighted and an area picked. */
function panelKeys(options: RigOptions): Set<string> {
  const rig = fakeApi(options);
  activate(rig.api);
  render(<AdvancedExposurePanel />);
  if (!options.maskId) {
    act(() => rig.api.settings.set(KEYS.mode, "spot"));
    fireEvent.click(screen.getByRole("button", { name: "Auto" }));
    act(() => rig.pickArea({ x0: 0.25, y0: 0.2, x1: 0.5, y1: 0.5 }));
  }
  cleanup();
  return rig.asked;
}

/** Every key the extension shows: what it registers, what its panel asks for
 *  in every state it has, and every notice Auto, Measure and Match post. */
function shownKeys(): Set<string> {
  const keys = new Set<string>([manifest.name]);
  const rig = fakeApi();
  activate(rig.api);
  for (const p of rig.panels) keys.add(p.title);
  for (const s of rig.settingsSections) {
    if (s.title) keys.add(s.title);
    for (const f of s.fields) {
      keys.add(f.label);
      if (f.hint) keys.add(f.hint);
      if (f.type === "select") for (const o of f.options) keys.add(o.label);
    }
  }
  for (const options of [{}, { cameraEc: -0.7 }, { maskId: "m1" }]) for (const k of panelKeys(options)) keys.add(k);
  for (const message of Object.values(MESSAGES)) {
    for (const k of typeof message === "string" ? [message] : Object.values(message)) keys.add(k);
  }
  return keys;
}

describe("Advanced Exposure in other languages", () => {
  it("declares the languages it ships, and needs the Safelight that reads them", () => {
    const files = readdirSync(LOCALES).map((f) => f.replace(/\.json$/, "")).sort();
    expect([...manifest.languages.available].sort()).toEqual(files);
    expect(manifest.minAppVersion).toBe("3.2.11");
  });

  it("translates every key it shows, in every language, with the same placeholders", () => {
    const keys = [...shownKeys()].sort();
    for (const code of manifest.languages.available) {
      const table = locale(code);
      expect(keys.filter((k) => !(k in table)), `${code} is missing`).toEqual([]);
      expect(Object.keys(table).filter((k) => !keys.includes(k)), `${code} has unused`).toEqual([]);
      for (const k of keys) expect(placeholders(table[k]), `${code} ${k}`).toEqual(placeholders(k));
    }
  });

  it("labels its rows, sections and buttons in the language in use, and keeps Undo's step names in English", () => {
    const de = locale("de");
    const rig = fakeApi({ language: "de", messages: de, cameraEc: -0.7 });
    activate(rig.api);
    const view = render(<AdvancedExposurePanel />);
    const exposure = rig.sliders(view.container)[0];
    expect(exposure.label).toBe(de.Exposure);
    expect(screen.getByRole("region", { name: de.Metering })).toBeTruthy();
    expect(screen.getByRole("button", { name: de["Undo camera EC ({ev})"].replace("{ev}", "−0.70 EV") })).toBeTruthy();
    act(() => exposure.onChange(1));
    act(() => exposure.onCommit?.());
    expect(rig.commits).toEqual(["Advanced Exposure exposure"]);
  });

  it("posts its notices in the language in use", () => {
    const fr = locale("fr");
    const rig = fakeApi({ language: "fr", messages: fr, cameraEc: -0.7 });
    activate(rig.api);
    expect(undoCameraEc()).toEqual({ kind: "done", status: fr["Exposure {ev}"].replace("{ev}", "+0.70 EV") });
  });
});
