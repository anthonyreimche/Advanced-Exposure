// The panel: the exposure rows, Highlight compression, Black level and
// Midtones, the meters and the series tools on the photo; Black level and
// Midtones alone in a mask; Shift+double-click auto and the Alt/Ctrl
// threshold view. Every row edits the extension's own values.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { activate } from "../src/index";
import { THRESHOLD_STAGE_ID, exposureKey, readExposure, toneKey } from "../src/params";
import { AdvancedExposurePanel } from "../src/Panel";
import { React } from "../src/rt";
import { KEYS } from "../src/settings";
import type { FloatFrame } from "../src/safelight";
import { fakeApi, floatFrame, point, type RenderCall, type RigOptions } from "./support/fake-api";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const evOf = (call: RenderCall) => readExposure(call.options?.paramBag ?? {}).ev;
const scene = (call: RenderCall): FloatFrame =>
  floatFrame(40, 30, () => {
    const v = 0.045 * 2 ** evOf(call);
    return [v, v, v];
  });

function setup(options: RigOptions = {}) {
  const rig = fakeApi(options);
  activate(rig.api);
  rig.setRender(scene);
  const view = render(<AdvancedExposurePanel />);
  const slider = (label: string) => {
    const found = rig.sliders(view.container).find((s) => s.label === label);
    if (!found) throw new Error(`no ${label} slider`);
    return found;
  };
  return { rig, view, slider };
}

const flush = () => act(() => vi.advanceTimersByTimeAsync(0));
const labels = (rig: ReturnType<typeof fakeApi>, root: ParentNode) => rig.sliders(root).map((s) => s.label);

describe("rows", () => {
  it("shows the exposure rows, Highlight compression, Black level and Midtones, in that order", () => {
    const { rig, view } = setup();
    expect(labels(rig, view.container)).toEqual([
      "Exposure",
      "Contrast",
      "Highlights",
      "Shadows",
      "Whites",
      "Blacks",
      "Amount",
      "Threshold",
      "Black level",
      "Midtones",
      "Target",
    ]);
  });

  it("edits the exposure stage's values, Exposure in hundredths", () => {
    const { rig, slider } = setup({ bag: { [exposureKey("ev")]: 0.5, [exposureKey("contrast")]: 10 } });
    expect(slider("Exposure")).toMatchObject({ value: 0.5, min: -5, max: 5, step: 0.01, defaultValue: 0, icon: "core.exposure" });
    expect(slider("Contrast")).toMatchObject({ value: 10, min: -100, max: 100, step: 1, icon: "core.contrast" });
    act(() => slider("Exposure").onChange(1.37));
    expect(rig.bag()[exposureKey("ev")]).toBe(1.37);
    expect(rig.commits).toEqual([]);
    act(() => slider("Exposure").onCommit?.());
    expect(rig.commits).toEqual(["Advanced Exposure exposure"]);
  });

  it("edits Highlight compression's amount and threshold", () => {
    const { rig, slider } = setup({ bag: { [exposureKey("threshold")]: 70 } });
    expect(slider("Amount")).toMatchObject({ value: 0, min: 0, max: 100, step: 1, defaultValue: 0 });
    expect(slider("Threshold")).toMatchObject({ value: 70, min: 50, max: 95, step: 1, defaultValue: 80 });
    act(() => slider("Amount").onChange(40));
    act(() => slider("Threshold").onChange(85));
    expect(rig.bag()).toEqual({ [exposureKey("compression")]: 40, [exposureKey("threshold")]: 85 });
    act(() => slider("Threshold").onCommit?.());
    expect(rig.commits).toEqual(["Advanced Exposure compression threshold"]);
  });

  it("shows each value on its row's step, leaving the bag as it is", () => {
    const { rig, slider } = setup({ bag: { [exposureKey("ev")]: 0.0938, [exposureKey("contrast")]: 10.6, [toneKey("black")]: 0.3172846 } });
    expect(slider("Exposure").value).toBe(0.09);
    expect(slider("Contrast").value).toBe(11);
    expect(slider("Black level").value).toBe(0.32);
    expect(rig.bag()[exposureKey("ev")]).toBe(0.0938);
  });

  it("groups the rows in tight stacks, the groups further apart", () => {
    const { rig, view } = setup();
    const group = (label: string) => {
      const el = [...view.container.querySelectorAll("[data-slider]")].find((e) => e.textContent?.startsWith(`${label} `));
      return el?.parentElement;
    };
    const exposure = group("Exposure");
    expect(exposure?.getAttribute("data-gap")).toBe("2");
    expect(rig.sliders(exposure ?? view.container).map((s) => s.label)).toEqual(["Exposure", "Contrast", "Highlights", "Shadows", "Whites", "Blacks"]);
    expect(group("Amount")?.getAttribute("data-gap")).toBe("2");
    expect(group("Black level")?.getAttribute("data-gap")).toBe("2");
  });

  it("spaces the panel as Basic and Detail do: Auto's own margin above the rows, 4 px between groups", () => {
    const { view } = setup();
    const root = view.container.firstElementChild;
    const auto = screen.getByRole("button", { name: "Auto" });
    expect(auto.parentElement).toBe(root);
    expect(root?.getAttribute("data-gap")).toBe("0");
    const groups = auto.nextElementSibling;
    expect(groups?.getAttribute("data-gap")).toBe("4");
    expect(groups?.querySelector('section[aria-label="Highlight compression"]')?.parentElement).toBe(groups);
    expect(groups?.querySelector('section[aria-label="Series"]')?.parentElement).toBe(groups);
  });

  it("adds no undo step for a reset of a row the photo holds no value for", () => {
    const { rig, slider } = setup();
    for (const label of ["Exposure", "Whites", "Blacks", "Amount", "Threshold", "Black level", "Midtones"]) {
      const row = slider(label);
      act(() => {
        row.onChange(row.defaultValue ?? 0);
        row.onCommit?.();
      });
    }
    expect(rig.bag()).toEqual({});
    expect(rig.commits).toEqual([]);
  });

  it("adds no step for a second or third reset of a row the photo holds no value for", () => {
    const { rig, slider } = setup();
    for (const label of ["Whites", "Blacks", "Shadows", "Midtones"]) {
      for (let i = 0; i < 3; i++) {
        const row = slider(label);
        act(() => {
          row.onChange(row.defaultValue ?? 0);
          row.onCommit?.();
        });
      }
    }
    expect(Object.values(rig.bag()).filter((v) => v !== undefined)).toEqual([]);
    expect(rig.commits).toEqual([]);
  });

  it("adds no step for a drag that ends where an unset row started, and one for a real change", () => {
    const { rig, slider } = setup({ bag: { [exposureKey("contrast")]: 30 } });
    act(() => slider("Whites").onChange(12));
    act(() => slider("Whites").onChange(0));
    act(() => slider("Whites").onCommit?.());
    expect(rig.bag()).toEqual({ [exposureKey("contrast")]: 30 });
    expect(rig.commits).toEqual([]);
    act(() => {
      slider("Contrast").onChange(0);
      slider("Contrast").onCommit?.();
    });
    expect(rig.bag()).toEqual({ [exposureKey("contrast")]: 0 });
    expect(rig.commits).toEqual(["Advanced Exposure contrast"]);
    act(() => slider("Whites").onChange(15));
    act(() => slider("Whites").onCommit?.());
    expect(rig.bag()[exposureKey("whites")]).toBe(15);
    expect(rig.commits).toEqual(["Advanced Exposure contrast", "Advanced Exposure whites"]);
  });

  it("adds no step for a reset of an unset row in a mask", () => {
    const { rig, slider } = setup({ maskId: "m1" });
    act(() => {
      slider("Midtones").onChange(0);
      slider("Midtones").onCommit?.();
    });
    expect(rig.maskBag()).toEqual({});
    expect(rig.commits).toEqual([]);
  });

  it("edits Black level and Midtones in its own stage's bag", () => {
    const { rig, slider } = setup();
    expect(slider("Black level")).toMatchObject({ min: -2, max: 5, step: 0.01, defaultValue: 0 });
    expect(slider("Midtones")).toMatchObject({ min: -2, max: 2, step: 0.01, defaultValue: 0 });
    act(() => slider("Midtones").onChange(0.6));
    expect(rig.bag()).toEqual({ [toneKey("midtones")]: 0.6 });
  });

  it("insets the photo's panel as core's panels do, and leaves a mask's rows to the mask card", () => {
    const { view } = setup();
    expect((view.container.firstElementChild as HTMLElement).style.padding).toBe("12px");
    cleanup();
    const masked = setup({ maskId: "m1" });
    expect((masked.view.container.firstElementChild as HTMLElement).style.padding).toBe("");
  });

  it("heads Black level and Midtones with their own section, apart from Highlight compression", () => {
    const { rig, view } = setup();
    const section = (title: string) => {
      const found = view.container.querySelector(`section[aria-label="${title}"]`);
      if (!found) throw new Error(`no ${title} section`);
      return found;
    };
    expect(labels(rig, section("Highlight compression"))).toEqual(["Amount", "Threshold"]);
    expect(labels(rig, section("Black level and midtones"))).toEqual(["Black level", "Midtones"]);
  });

  it("offers only Black level and Midtones in a mask, writing the mask's bag", () => {
    const { rig, view, slider } = setup({ maskId: "m1" });
    expect(labels(rig, view.container)).toEqual(["Black level", "Midtones"]);
    act(() => slider("Black level").onChange(1.5));
    expect(rig.maskBag()).toEqual({ [toneKey("black")]: 1.5 });
    expect(rig.bag()).toEqual({});
    expect(screen.queryByRole("button", { name: "Auto" })).toBeNull();
  });
});

describe("auto", () => {
  it("runs the chosen meter on Auto with its intensity, and reports the result", async () => {
    const { rig } = setup();
    act(() => {
      rig.api.settings.set(KEYS.mode, "average");
      rig.api.settings.set(KEYS.target, 1);
    });
    fireEvent.click(screen.getByRole("button", { name: "Auto" }));
    await flush();
    expect(rig.bag()[exposureKey("ev")]).toBe(3);
    expect(rig.commits).toEqual(["Advanced Exposure auto (Average)"]);
    expect(rig.notices).toEqual([{ message: "Exposure +3.00 EV", tone: "success", progress: null, closed: false }]);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("shows a measurement under way as a notice, and a failure as a warning", async () => {
    const { rig } = setup();
    rig.setRender(() => null);
    fireEvent.click(screen.getByRole("button", { name: "Auto" }));
    expect(rig.notices).toEqual([{ message: "Measuring…", progress: 0, closed: false }]);
    await flush();
    expect(rig.notices).toEqual([
      { message: "Couldn't measure the photo: this graphics card has no float render targets.", tone: "warning", progress: null, closed: false },
    ]);
  });

  it("keeps the mode, intensity and target as preferences", () => {
    const { rig, slider } = setup();
    fireEvent.change(screen.getByRole("combobox", { name: "Meter mode" }), { target: { value: "ettr" } });
    expect(rig.settings.get(KEYS.mode)).toBe("ettr");
    fireEvent.click(screen.getByRole("radio", { name: "Strong" }));
    expect(rig.settings.get(KEYS.intensity)).toBe(75);
    act(() => slider("Target").onChange(-0.7));
    expect(rig.settings.has(KEYS.target)).toBe(false);
    act(() => slider("Target").onCommit?.());
    expect(rig.settings.get(KEYS.target)).toBe(-0.7);
    expect(rig.bag()).toEqual({});
  });

  it("snaps a typed Target to its 0.1 step, shown and saved", () => {
    const { rig, slider } = setup();
    act(() => slider("Target").onChange(0.37));
    expect(slider("Target").value).toBe(0.4);
    act(() => slider("Target").onCommit?.());
    expect(rig.settings.get(KEYS.target)).toBe(0.4);
    expect(slider("Target").value).toBe(0.4);
    act(() => {
      slider("Target").onChange(1.04);
      slider("Target").onCommit?.();
    });
    expect(rig.settings.get(KEYS.target)).toBe(1);
  });

  it("shows a stored off-step Target on its step", () => {
    const { rig, slider } = setup();
    act(() => rig.api.settings.set(KEYS.target, 0.37));
    expect(slider("Target").value).toBe(0.4);
  });

  it("saves the Target's reset, which core sends as a change and a commit in one go", () => {
    const { rig, slider } = setup();
    act(() => rig.api.settings.set(KEYS.target, 1.1));
    const target = slider("Target");
    expect(target.value).toBe(1.1);
    act(() => {
      target.onChange(0);
      target.onCommit?.();
    });
    expect(rig.settings.get(KEYS.target)).toBe(0);
    expect(slider("Target").value).toBe(0);
  });

  it("sets one value on Shift+double-click: Exposure, Whites, Blacks and Black level offer it", () => {
    const { slider } = setup();
    for (const label of ["Exposure", "Whites", "Blacks", "Black level"]) expect(slider(label).onAuto).toBeTypeOf("function");
    for (const label of ["Contrast", "Highlights", "Shadows", "Amount", "Threshold", "Midtones", "Target"]) {
      expect(slider(label).onAuto).toBeUndefined();
    }
  });

  it("meters Exposure alone on Shift+double-click", async () => {
    const { rig, slider } = setup();
    act(() => slider("Exposure").onAuto?.());
    await flush();
    expect(rig.bag()[exposureKey("ev")]).toBe(2);
    expect(rig.commits).toEqual(["Advanced Exposure auto (Average)"]);
  });

  it("stands Spot weighted down when another tool or a picker takes the canvas", async () => {
    const { rig } = setup();
    act(() => rig.api.settings.set(KEYS.mode, "spot"));
    fireEvent.click(screen.getByRole("button", { name: "Auto" }));
    expect(rig.notices).toEqual([{ message: "Drag a rectangle on the image, or click a spot. Esc cancels.", closed: false }]);
    act(() => rig.cancelAreaPick());
    expect(rig.notices[0]?.closed).toBe(true);
    await flush();
    expect(rig.commits).toEqual([]);
  });

  it("drops the first hint when Auto is pressed again before a pick", () => {
    const { rig } = setup();
    act(() => rig.api.settings.set(KEYS.mode, "spot"));
    fireEvent.click(screen.getByRole("button", { name: "Auto" }));
    fireEvent.click(screen.getByRole("button", { name: "Auto" }));
    expect(rig.notices.map((n) => n.closed)).toEqual([true, false]);
    expect(rig.areaPick()).not.toBeNull();
  });

  it("waits for an area of the image for Spot weighted, and meters it once picked", async () => {
    const { rig } = setup();
    act(() => rig.api.settings.set(KEYS.mode, "spot"));
    fireEvent.click(screen.getByRole("button", { name: "Auto" }));
    expect(rig.areaPick()).not.toBeNull();
    expect(rig.notices).toEqual([{ message: "Drag a rectangle on the image, or click a spot. Esc cancels.", closed: false }]);
    act(() => rig.pickArea({ x0: 0.25, y0: 0.2, x1: 0.5, y1: 0.5 }));
    await flush();
    expect(rig.areaPick()).toBeNull();
    expect(rig.renders.length).toBeGreaterThan(0);
    expect(rig.renders.every((c) => c.kind === "view")).toBe(true);
    expect(rig.commits).toEqual(["Advanced Exposure auto (Spot weighted)"]);
    expect(rig.notices.map((n) => [n.message, n.closed])).toEqual([
      ["Drag a rectangle on the image, or click a spot. Esc cancels.", true],
      [expect.stringMatching(/^Exposure /), false],
    ]);
  });
});

describe("threshold view", () => {
  it("shows clipped highlights while Exposure, Highlights, Whites or compression is dragged with Alt or Ctrl", () => {
    const { rig, slider } = setup();
    for (const label of ["Exposure", "Highlights", "Whites", "Amount", "Threshold"]) {
      act(() => slider(label).onModifierPreview?.(true));
      expect(rig.viewValues()?.[`${THRESHOLD_STAGE_ID}.mode`]).toBe(1);
      act(() => slider(label).onModifierPreview?.(false));
      expect(rig.viewValues()).toBeNull();
    }
  });

  it("shows crushed shadows for Shadows, Blacks and Black level, at the warning levels", () => {
    const { rig, slider } = setup();
    act(() => rig.api.settings.set(KEYS.lowLevel, 10));
    for (const label of ["Shadows", "Blacks", "Black level"]) {
      act(() => slider(label).onModifierPreview?.(true));
      expect(rig.viewValues()).toEqual({
        [`${THRESHOLD_STAGE_ID}.mode`]: 2,
        [`${THRESHOLD_STAGE_ID}.high`]: 250 / 255,
        [`${THRESHOLD_STAGE_ID}.low`]: 10 / 255,
      });
      act(() => slider(label).onModifierPreview?.(false));
    }
  });

  it("marks crushed pixels by the shadow warning's rule, the one Shift+double-click on Blacks counts by", () => {
    const { rig, slider } = setup();
    act(() => slider("Blacks").onModifierPreview?.(true));
    expect(rig.viewValues()?.[`${THRESHOLD_STAGE_ID}.mode`]).toBe(2);
    act(() => slider("Blacks").onModifierPreview?.(false));
    act(() => rig.api.settings.set(KEYS.shadowRule, "any"));
    act(() => slider("Blacks").onModifierPreview?.(true));
    expect(rig.viewValues()?.[`${THRESHOLD_STAGE_ID}.mode`]).toBe(3);
  });

  it("is never part of the edit", () => {
    const { rig, slider } = setup();
    act(() => slider("Whites").onModifierPreview?.(true));
    expect(Object.keys(rig.bag()).some((k) => k.startsWith(THRESHOLD_STAGE_ID))).toBe(false);
  });

  it("lets go of the view when the panel closes mid-preview", () => {
    const { rig, view, slider } = setup();
    act(() => slider("Whites").onModifierPreview?.(true));
    view.unmount();
    expect(rig.viewValues()).toBeNull();
  });
});

describe("series", () => {
  it("offers the camera's compensation, and undoes it", () => {
    const { rig } = setup({ cameraEc: 0.7 });
    const button = screen.getByRole("button", { name: "Undo camera EC (+0.70 EV)" });
    fireEvent.click(button);
    expect(rig.bag()[exposureKey("ev")]).toBe(-0.7);
    expect(rig.notices).toEqual([{ message: "Exposure −0.70 EV", tone: "success", closed: false }]);
  });

  it("keeps Measure and Match together when the row wraps", () => {
    setup({ cameraEc: 2.67 });
    const pair = screen.getByRole("button", { name: "Measure" }).parentElement;
    expect(pair?.contains(screen.getByRole("button", { name: "Match" }))).toBe(true);
    expect(pair?.contains(screen.getByRole("button", { name: "Undo camera EC (+2.67 EV)" }))).toBe(false);
  });

  it("disables Undo camera EC when the camera recorded none", () => {
    setup();
    expect((screen.getByRole("button", { name: "Undo camera EC" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("arms Measure and Match on the image, one press each, letting go after", async () => {
    const { rig } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Measure" }));
    expect(rig.pickDrag()).not.toBeNull();
    act(() => rig.pickDrag()?.onPress?.(point(200, 150), { x: 0.5, y: 0.5 }));
    await flush();
    expect(rig.pickDrag()).toBeNull();
    expect(rig.settings.get(KEYS.match)).toBeCloseTo(0.045, 6);
    act(() => rig.develop.setState({ photoId: "photo-2" }));
    rig.setRender((call) =>
      floatFrame(40, 30, () => {
        const v = 0.01125 * 2 ** evOf(call);
        return [v, v, v];
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Match" }));
    act(() => rig.pickDrag()?.onPress?.(point(200, 150), { x: 0.5, y: 0.5 }));
    await flush();
    expect(rig.bag()[exposureKey("ev")]).toBe(2);
    expect(rig.commits).toEqual(["Advanced Exposure match"]);
  });

  it("stays armed with the same tool while the panel re-renders", () => {
    const { rig, slider } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Measure" }));
    const tool = rig.pickDrag();
    act(() => slider("Exposure").onChange(0.5));
    act(() => rig.settle());
    expect(rig.pickDrag()).toBe(tool);
    expect(screen.getByRole("button", { name: "Measure" }).getAttribute("data-active")).toBe("true");
  });

  it("disarms when core lets go of the tool, and when the panel closes", () => {
    const { rig, view } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Measure" }));
    act(() => rig.dropPickDrag());
    expect(screen.getByRole("button", { name: "Measure" }).getAttribute("data-active")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Match" }));
    view.unmount();
    expect(rig.pickDrag()).toBeNull();
  });
});
