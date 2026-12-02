// Preferences ▸ Advanced Exposure: the warning levels, the shares, and the
// rule the clipping view and Auto count a crushed pixel by.

import { describe, expect, it } from "vitest";
import { initRuntime } from "../src/rt";
import { KEYS, SETTINGS, readPrefs } from "../src/settings";
import { fakeApi } from "./support/fake-api";

describe("the shadow warning's rule", () => {
  it("is a preference, every channel by default, as core's shadow clipping warning counts", () => {
    const field = SETTINGS.fields.find((f) => f.key === KEYS.shadowRule);
    expect(field).toMatchObject({ type: "select", default: "all" });
    expect(field?.type === "select" && field.options.map((o) => o.value)).toEqual(["all", "any"]);
    initRuntime(fakeApi().api);
    expect(readPrefs().shadowRule).toBe("all");
  });

  it("reads back what was chosen, and every channel for anything else", () => {
    const rig = fakeApi();
    initRuntime(rig.api);
    rig.api.settings.set(KEYS.shadowRule, "any");
    expect(readPrefs().shadowRule).toBe("any");
    rig.api.settings.set(KEYS.shadowRule, "some");
    expect(readPrefs().shadowRule).toBe("all");
  });

  it("leaves the level's hint to the level, not to one rule", () => {
    const level = SETTINGS.fields.find((f) => f.key === KEYS.lowLevel);
    expect(level?.hint).not.toMatch(/all at or below/);
  });
});

describe("the frame Auto counts clipped pixels on", () => {
  it("is a preference, full size by default, as an export carries the pixels", () => {
    const field = SETTINGS.fields.find((f) => f.key === KEYS.clipFrame);
    expect(field).toMatchObject({ type: "select", default: "full" });
    expect(field?.type === "select" && field.options.map((o) => o.value)).toEqual(["full", "small"]);
    initRuntime(fakeApi().api);
    expect(readPrefs().clipFrame).toBe("full");
  });

  it("reads back what was chosen, and full size for anything else", () => {
    const rig = fakeApi();
    initRuntime(rig.api);
    rig.api.settings.set(KEYS.clipFrame, "small");
    expect(readPrefs().clipFrame).toBe("small");
    rig.api.settings.set(KEYS.clipFrame, "huge");
    expect(readPrefs().clipFrame).toBe("full");
  });

  it("names the frame in the clip share's hint", () => {
    const share = SETTINGS.fields.find((f) => f.key === KEYS.clipShare);
    expect(share?.hint).toMatch(/Auto clip measurement/);
  });
});

describe("the metering target", () => {
  it("reads a stored value off its 0.1 step on the step, as Auto meters to it", () => {
    const rig = fakeApi();
    initRuntime(rig.api);
    rig.api.settings.set(KEYS.target, 1.04);
    expect(readPrefs().target).toBe(1);
    rig.api.settings.set(KEYS.target, 0.37);
    expect(readPrefs().target).toBe(0.4);
  });
});
