import * as ImageManipulator from 'expo-image-manipulator';

type Ladder = readonly (readonly [width: number, quality: number])[];

/** Event cover photos: up to 250k characters. */
export const COVER_PHOTO = { maxChars: 250_000, ladder: [[800, 0.6], [640, 0.5], [480, 0.4]] as Ladder };
/** Chat photos: smaller (every member downloads them with the chat). The server accepts up to 200k. */
export const CHAT_PHOTO = { maxChars: 150_000, ladder: [[720, 0.55], [560, 0.45], [420, 0.4], [320, 0.35]] as Ladder };

/**
 * Shrinks a picked photo into a JPEG data URI that fits `maxChars`, trying smaller sizes until it does.
 * Returns null if even the smallest attempt is too big. Re-encoding also strips location (EXIF) data.
 */
export async function compressToDataUri(
  uri: string,
  preset: { maxChars: number; ladder: Ladder } = COVER_PHOTO,
): Promise<string | null> {
  for (const [width, compress] of preset.ladder) {
    const out = await ImageManipulator.manipulateAsync(uri, [{ resize: { width } }], {
      compress,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    });
    if (out.base64 && out.base64.length <= preset.maxChars) return `data:image/jpeg;base64,${out.base64}`;
  }
  return null;
}