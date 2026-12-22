// A bill photo is shrunk here before it is sent (BUILD_PLAN 3.2): a phone photo is 4000 px and several MB, the
// reader needs about 1800 px, and Render has 512 MB and 0.1 CPU. The browser decodes it, honouring the EXIF
// orientation, and sends a JPEG whatever the original was (HEIC from an iPhone included, where the browser can open it).
export const PHOTO_SIDE = 1800;
const QUALITY = 0.85;

export function fitted(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, PHOTO_SIDE / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** The photo as a JPEG no larger than PHOTO_SIDE on its long side; throws when the browser cannot open it. */
export async function shrink(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const size = fitted(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const draw = canvas.getContext("2d");
  if (!draw) throw new Error("no canvas");
  draw.fillStyle = "#fff"; // a transparent PNG becomes black text on white, not on black
  draw.fillRect(0, 0, size.width, size.height);
  draw.drawImage(bitmap, 0, 0, size.width, size.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", QUALITY));
  if (!blob) throw new Error("no jpeg");
  return blob;
}

/** The blob's bytes as base64, for the JSON body the API takes. */
export function base64Of(blob: Blob): Promise<string> {
  return new Promise((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result).split(",", 2)[1] ?? "");
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(blob);
  });
}
