// Fixed educational work inputs. No chip counts, duration or device-performance estimates.
export const EXAMPLE_FILES = Object.freeze([
  "mountain.jpg",
  "poster.png",
  "lake.jpg",
  "notes.txt",
]);

/** @param {unknown} extension */
export function selectExampleFiles(extension) {
  const ext = String(extension).trim().toLowerCase();
  if (!/^\.[a-z0-9]{1,8}$/.test(ext))
    return { error: ".jpg처럼 점과 확장자를 입력하세요.", files: [] };
  return {
    error: null,
    files: EXAMPLE_FILES.filter((file) => file.endsWith(ext)),
    extension: ext,
  };
}

/** CPU-side pixel calculations for this web example, not a model of Photoshop internals.
 * @param {unknown} input
 */
export function correctPhotoPixels(
  input,
  { brightness = 0, contrast = 0, warmth = 0 } = {},
) {
  if (!(input instanceof Uint8ClampedArray) || input.length % 4 !== 0)
    throw Error("RGBA pixels required");
  if (
    ![brightness, contrast, warmth].every(
      (n) => Number.isFinite(n) && n >= -40 && n <= 40,
    )
  )
    throw Error("Adjustment outside example range");
  const out = new Uint8ClampedArray(input.length),
    gain = 1 + brightness / 100,
    slope = 1 + contrast / 100;
  for (let i = 0; i < input.length; i += 4) {
    out[i] = (input[i] * gain - 128) * slope + 128 + warmth * 0.5;
    out[i + 1] = (input[i + 1] * gain - 128) * slope + 128;
    out[i + 2] = (input[i + 2] * gain - 128) * slope + 128 - warmth * 0.5;
    out[i + 3] = input[i + 3];
  }
  return out;
}
