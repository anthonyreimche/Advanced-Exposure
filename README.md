# Advanced Exposure for Safelight

Exposure where a true exposure belongs: on the linear image, ahead of any tone
mapping. It runs on its own. With Basic also installed, both apply,
Advanced Exposure first, then Basic's tone block. Around its values it adds
metering, automation and a clipping view. The specification, with the maths,
is [docs/SPEC.md](docs/SPEC.md); the survey of exposure tools it draws on is
[docs/RESEARCH.md](docs/RESEARCH.md).

- **Exposure** in hundredths of a stop (±5): an exact gain in linear light.
- **Contrast** in stops about middle grey, and **Highlights, Shadows, Whites,
  Blacks**, each moving its band of the tonal range: Highlights and Shadows
  by up to 1.5 stops, Whites by up to 2, and Blacks lifting by up to 2 and
  lowering by up to 6, with brightness always kept in order.
- **Highlight compression:** **Amount** rolls the brightest channel off from
  the **Threshold** towards white, keeping hue. Off by default.
- **Black level:** the level, in percent of white and in linear light, that
  becomes black, with white kept.
- **Midtones:** moves middle grey up to two stops either way, with black and
  white fixed.
- **Auto** (top right) runs the meter mode chosen under Metering:
  - **Average** and **Centre-weighted** place the photo's log average on the
    Target, in stops from middle grey.
  - **Spot weighted** asks you to drag a rectangle on the image, or click a
    spot.
  - **Highlight priority** only darkens, until the brightest half percent is
    under the highlight warning level.
  - **Expose to the right** puts a percentile of the brightest channel on that
    level, darker or brighter.

  **Intensity** (Slight, Medium, Strong, Full) applies 25 to 100 % of the
  metered change.
- **Shift+double-click** a slider to set it alone: Exposure meters with the
  current mode, and Whites, Blacks and Black level go to where the clip
  share (0.1 % by default) of the photo reaches the warning levels, counted
  on the full-size frame Develop renders, so an export at that size carries
  the share. While the view is zoomed in on part of the photo they count on
  a small frame instead, and the notice says so. Whites moves its band by at
  most two stops, Blacks lowers by up to six and lifts by up to two, and
  Black level reaches 5 % of white. Some photos are out of their reach, and
  then the slider stays where it is and a notice gives the share at the
  slider's end:
  - Whites can't hold highlights blown about two stops or more past white,
    and can't raise highlights that sit too far below white to reach the
    warning level.
  - Blacks can't lift shadows at true black clear of the warning level, and
    can't crush the darkest pixels when they sit too far above it.
  - Black level can't crush the darkest pixels when they sit too far above
    black for its 5 % reach, and can't lift shadows at true black clear of
    the warning level.

  A plain double-click still resets, and adds no undo step when the row is
  already at its default, however often it is pressed.
- **Clipping view:** hold Alt or Ctrl while dragging Exposure, Highlights,
  Whites or Highlight compression, and the image goes black except where a
  channel reaches the highlight warning level, shown in that channel's colour.
  Shadows, Blacks and Black level show crushed pixels on white. The view
  counts a pixel by the same rule as Shift+double-click. At fit it shows the
  frame scaled to the screen, which smooths the noise a hard clip catches at
  full size, so it marks fewer pixels than Auto counts; at 100 % it marks
  each one. It appears only in the live view, never in an export or a
  thumbnail.
- **Series:**
  - **Undo camera EC** cancels the exposure compensation the camera was set
    to.
  - **Measure** a spot on a reference photo, then **Match** the same subject
    on the next photos, to give them the same brightness.

The warning levels (250 and 5 on the 0–255 scale), the clip share, the
Expose to the right percentile, **Shadow warning counts** and **Auto clip
measurement** are in **Preferences ▸ Advanced Exposure**. Auto clip
measurement counts at full size (the default) or on a small frame, which is
quicker but averages the noise away, so an export then clips more than the
share. Shadow warning counts a pixel as crushed when every channel reaches
the shadow warning level (the default), or when any
channel does, in which case the clipping view marks each crushed channel. The
meter mode, intensity, target and the measured spot are kept between photos.

Needs Safelight 3.2.9, which picks an area of the image for Spot weighted and
places a press on the frame for Measure and Match.

**In masks:** add Advanced Exposure to a mask from the Masking panel's Adjust
tab for a Black level and Midtones inside the mask. It needs the current
processing: on a photo edited in an earlier Safelight, use Update processing
first.

## Languages

From 1.1.0, on Safelight 3.2.11 or newer, the panel, its notices and Preferences ▸ Advanced Exposure follow Safelight's language: English, French, German, Simplified Chinese and Traditional Chinese. The translations are in `locales/`, keyed by the English text. Undo's step names stay in English, because they are saved with the edit.

## Development

```bash
npm install
npm run check      # typecheck, build, then the unit tests
npm run test:gpu   # the stages on a SafeLight checkout's WebGL rig (SAFELIGHT_CORE=…)
```

`npm test` reads `dist/` for the bundle checks, so build first.

## Licence

GPL-3.0-or-later. See [LICENSE](LICENSE).
