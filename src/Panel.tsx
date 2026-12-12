// The panel. On the photo: the exposure stage's rows and Highlight
// compression, Black level and Midtones, Metering, and Series. In a mask, Black
// level and Midtones alone. Every row edits the param bag through the param
// scope. A drag writes live and commits on
// release, so one gesture is one undo step. Alt or Ctrl held during a drag
// shows the threshold view; Shift+double-click sets a row automatically.

import {
  type AutoResult,
  autoBlackLevel,
  autoBlacks,
  autoExposure,
  autoWhites,
  cameraEc,
  matchSpot,
  measureSpot,
  signedEv,
  undoCameraEc,
} from "./auto";
import { DEFAULT_EXPOSURE, DEFAULT_TONE, EXPOSURE_RANGES, TONE_RANGES, snapTo } from "./model";
import {
  exposureKey,
  readExposure,
  readTone,
  thresholdView,
  toneKey,
  type ExposureKey,
  type ThresholdMode,
  type ToneKey,
} from "./params";
import { React, api } from "./rt";
import type { CanvasPoint, FrameUv, NoticeOptions, ParamScope, SliderProps } from "./safelight";
import {
  INTENSITIES,
  INTENSITY_LABEL,
  KEYS,
  METER_MODES,
  MODE_LABEL,
  TARGET_RANGE,
  readPrefs,
  usePrefs,
  type Prefs,
} from "./settings";

const EXPOSURE_ROWS: readonly { key: ExposureKey; label: string }[] = [
  { key: "ev", label: "Exposure" },
  { key: "contrast", label: "Contrast" },
  { key: "highlights", label: "Highlights" },
  { key: "shadows", label: "Shadows" },
  { key: "whites", label: "Whites" },
  { key: "blacks", label: "Blacks" },
];

const COMPRESSION_ROWS: readonly { key: ExposureKey; label: string; commit: string }[] = [
  { key: "compression", label: "Amount", commit: "highlight compression" },
  { key: "threshold", label: "Threshold", commit: "compression threshold" },
];

const TONE_ROWS: readonly { key: ToneKey; label: string }[] = [
  { key: "black", label: "Black level" },
  { key: "midtones", label: "Midtones" },
];

/** Which threshold view a row shows while dragged with Alt or Ctrl. */
const PREVIEW: Readonly<Partial<Record<ExposureKey | ToneKey, ThresholdMode>>> = {
  ev: "highlights",
  highlights: "highlights",
  whites: "highlights",
  compression: "highlights",
  threshold: "highlights",
  shadows: "shadows",
  blacks: "shadows",
  black: "shadows",
};

type Report = (result: AutoResult) => void;

const noticeOf = (r: AutoResult): NoticeOptions =>
  r.kind === "done" ? { message: r.status, tone: "success" } : { message: r.reason, tone: "warning" };

/** A result as a notice: a success goes by itself, a failure stays until dismissed. */
const report: Report = (r) => void api.ui.notify(noticeOf(r));

/** Runs `work` under a notice that shows it under way, then its result. */
function measuring(work: () => Promise<AutoResult>): void {
  const notice = api.ui.notify({ message: api.i18n.t("Measuring…"), progress: 0 });
  void work().then((r) => notice.update({ ...noticeOf(r), progress: null }));
}

/** The threshold view while a drag holds Alt or Ctrl, dropped when the panel
 *  closes mid-drag. */
function useThresholdPreview(prefs: Prefs) {
  const showing = React.useRef(false);
  React.useEffect(
    () => () => {
      if (showing.current) api.develop.setViewValues(null);
    },
    [],
  );
  return (mode: ThresholdMode | undefined): SliderProps["onModifierPreview"] =>
    mode &&
    ((active: boolean) => {
      showing.current = active;
      api.develop.setViewValues(active ? thresholdView(mode, prefs) : null);
    });
}

/** Each row's writes, one gesture at a time. A row the scope held no value
 *  for when the gesture began is left without one when the gesture ends on
 *  its default, so a reset there changes nothing and core adds no undo step. */
function useRowWrites(scope: ParamScope) {
  const unsetAtStart = React.useRef(new Map<string, boolean>());
  return {
    change(key: string, value: number, fallback: number) {
      // Core keeps a key written as undefined, so presence alone doesn't say unset.
      const unset = unsetAtStart.current.get(key) ?? scope.getParams()[key] === undefined;
      unsetAtStart.current.set(key, unset);
      scope.setParams({ [key]: unset && value === fallback ? undefined : value });
    },
    commit(key: string, label: string) {
      unsetAtStart.current.delete(key);
      scope.commit(label);
    },
  };
}

export function AdvancedExposurePanel() {
  const { Stack } = api.ui;
  const scope = api.develop.useParamScope();
  // A mask's copy sits in the mask card, which insets its body already. The
  // Auto button carries its own margin above the rows, as in Basic.
  return (
    <Stack gap={0} style={scope.maskId === null ? { padding: 12 } : undefined}>
      {scope.maskId === null ? <PhotoPanel scope={scope} /> : <ToneRows scope={scope} />}
    </Stack>
  );
}

interface ToneRowsProps {
  scope: ParamScope;
  preview?: (mode: ThresholdMode | undefined) => SliderProps["onModifierPreview"];
  onAutoBlack?: () => void;
}

function ToneRows({ scope, preview, onAutoBlack }: ToneRowsProps) {
  const { Slider } = api.components;
  const { Stack } = api.ui;
  const tone = readTone(scope.getParams());
  const writes = useRowWrites(scope);
  const t = api.i18n.useT();
  return (
    <Stack gap={2}>
      {TONE_ROWS.map(({ key, label }) => (
        <Slider
          key={key}
          label={t(label)}
          value={snapTo(tone[key], TONE_RANGES[key])}
          min={TONE_RANGES[key].min}
          max={TONE_RANGES[key].max}
          step={TONE_RANGES[key].step}
          defaultValue={DEFAULT_TONE[key]}
          onChange={(v) => writes.change(toneKey(key), v, DEFAULT_TONE[key])}
          onCommit={() => writes.commit(toneKey(key), `Advanced Exposure ${label.toLowerCase()}`)}
          onModifierPreview={preview?.(PREVIEW[key])}
          onAuto={key === "black" ? onAutoBlack : undefined}
        />
      ))}
    </Stack>
  );
}

function PhotoPanel({ scope }: { scope: ParamScope }) {
  const { AutoButton, Slider } = api.components;
  const { Section, Stack } = api.ui;
  const prefs = usePrefs();
  const hasPhoto = api.stores.useDevelopStore((s) => s.photoId !== null);
  const exposure = readExposure(scope.getParams());
  const preview = useThresholdPreview(prefs);
  const writes = useRowWrites(scope);
  const t = api.i18n.useT();

  const runAuto = () => {
    const now = readPrefs();
    if (now.mode === "spot") {
      const hint = api.ui.notify(t("Drag a rectangle on the image, or click a spot. Esc cancels."));
      api.develop.setAreaPick({
        onPick: (spot) => {
          hint.close();
          measuring(() => autoExposure(readPrefs(), spot));
        },
        onCancel: () => hint.close(),
      });
      return;
    }
    measuring(() => autoExposure(now));
  };

  const AUTO: Partial<Record<ExposureKey, () => void>> = {
    ev: runAuto,
    whites: () => measuring(() => autoWhites(readPrefs())),
    blacks: () => measuring(() => autoBlacks(readPrefs())),
  };

  const row = (key: ExposureKey, label: string, commit = label.toLowerCase(), icon?: string) => (
    <Slider
      key={key}
      icon={icon}
      label={t(label)}
      value={snapTo(exposure[key], EXPOSURE_RANGES[key])}
      min={EXPOSURE_RANGES[key].min}
      max={EXPOSURE_RANGES[key].max}
      step={EXPOSURE_RANGES[key].step}
      defaultValue={DEFAULT_EXPOSURE[key]}
      onChange={(v) => writes.change(exposureKey(key), v, DEFAULT_EXPOSURE[key])}
      onCommit={() => writes.commit(exposureKey(key), `Advanced Exposure ${commit}`)}
      onModifierPreview={preview(PREVIEW[key])}
      onAuto={AUTO[key]}
    />
  );

  return (
    <>
      <AutoButton title={t("Auto exposure ({mode})", { mode: t(MODE_LABEL[prefs.mode]) })} disabled={!hasPhoto} onClick={runAuto} />
      <Stack gap={4}>
        <Stack gap={2}>{EXPOSURE_ROWS.map(({ key, label }) => row(key, label, label.toLowerCase(), `core.${key === "ev" ? "exposure" : key}`))}</Stack>
        <Section title={t("Highlight compression")}>
          <Stack gap={2}>{COMPRESSION_ROWS.map(({ key, label, commit }) => row(key, label, commit))}</Stack>
        </Section>
        <Section title={t("Black level and midtones")}>
          <ToneRows scope={scope} preview={preview} onAutoBlack={() => measuring(() => autoBlackLevel(readPrefs()))} />
        </Section>
        <Metering prefs={prefs} />
        <Series report={report} measuring={measuring} />
      </Stack>
    </>
  );
}

function Metering({ prefs }: { prefs: Prefs }) {
  const { Slider } = api.components;
  const { Section, Select, SegmentedControl, Stack } = api.ui;
  const [draftTarget, setDraftTarget] = React.useState<number | null>(null);
  // Core's reset sends onChange and onCommit together, before a re-render, so
  // the commit reads the draft from a ref rather than this render's state.
  const draft = React.useRef<number | null>(null);
  const t = api.i18n.useT();
  return (
    <Section title={t("Metering")}>
      <Stack gap={6}>
        <Select
          ariaLabel={t("Meter mode")}
          value={prefs.mode}
          options={METER_MODES.map((m) => ({ value: m, label: t(MODE_LABEL[m]) }))}
          onChange={(v) => api.settings.set(KEYS.mode, v)}
        />
        <SegmentedControl
          size="sm"
          value={String(prefs.intensity)}
          options={INTENSITIES.map((i) => ({ value: String(i), label: t(INTENSITY_LABEL[i]), title: t("{percent} % of the metered change", { percent: i }) }))}
          onChange={(v) => api.settings.set(KEYS.intensity, Number(v))}
        />
        <Slider
          label={t("Target")}
          value={snapTo(draftTarget ?? prefs.target, TARGET_RANGE)}
          min={TARGET_RANGE.min}
          max={TARGET_RANGE.max}
          step={TARGET_RANGE.step}
          defaultValue={0}
          onChange={(v) => {
            draft.current = snapTo(v, TARGET_RANGE);
            setDraftTarget(draft.current);
          }}
          onCommit={() => {
            if (draft.current !== null) api.settings.set(KEYS.target, draft.current);
            draft.current = null;
            setDraftTarget(null);
          }}
        />
      </Stack>
    </Section>
  );
}

type PickKind = "measure" | "match";

interface SeriesProps {
  report: Report;
  measuring: (work: () => Promise<AutoResult>) => void;
}

function Series({ report, measuring }: SeriesProps) {
  const { Button, Row, Section } = api.ui;
  const photoId = api.stores.useDevelopStore((s) => s.photoId);
  const photos = api.stores.useCatalogStore((s) => s.photos);
  const ec = cameraEc(photoId, photos);
  const held = api.develop.usePickDragHeld();
  const [picking, setPicking] = React.useState<PickKind | null>(null);
  const t = api.i18n.useT();

  // Core lets go of the tool on Escape, or when another extension takes it.
  React.useEffect(() => {
    if (!held) setPicking(null);
  }, [held]);

  React.useEffect(() => {
    if (!picking) return;
    const onPress = (_point: CanvasPoint, uv: FrameUv | null = null) => {
      setPicking(null);
      measuring(() => (picking === "measure" ? measureSpot(uv) : matchSpot(uv, readPrefs())));
    };
    api.develop.setPickDrag({ onPress });
    return () => api.develop.setPickDrag(null);
  }, [picking, measuring]);

  const pickButton = (kind: PickKind, label: string, title: string) => (
    <Button
      size="sm"
      active={picking === kind}
      aria-pressed={picking === kind}
      title={t(title)}
      disabled={!photoId}
      onClick={() => setPicking(picking === kind ? null : kind)}
    >
      {t(label)}
    </Button>
  );

  return (
    <Section title={t("Series")}>
      <Row gap={6} wrap>
        <Button size="sm" disabled={ec === null} onClick={() => report(undoCameraEc())} title={t("Set Exposure to cancel the compensation the camera was set to")}>
          {ec === null ? t("Undo camera EC") : t("Undo camera EC ({ev})", { ev: signedEv(ec) })}
        </Button>
        <Row gap={6}>
          {pickButton("measure", "Measure", "Click a spot on the reference photo to keep its brightness (Esc cancels)")}
          {pickButton("match", "Match", "Click the same subject on this photo to give it the measured brightness (Esc cancels)")}
        </Row>
      </Row>
    </Section>
  );
}
