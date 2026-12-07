import { Capacitor } from "@capacitor/core";
import { Filesystem, Directory } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";

export const isNative = () => Capacitor.isNativePlatform();

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] || "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** Android WebView ignores <a download>, so write to cache and open the share sheet (Save to Drive / Files, Print, WhatsApp…). */
export async function saveAndShareNative(blob: Blob, filename: string, title?: string) {
  const data = await blobToBase64(blob);
  const res = await Filesystem.writeFile({
    path: filename,
    data,
    directory: Directory.Cache,
    recursive: true,
  });
  try {
    await Share.share({ title: title || filename, url: res.uri, dialogTitle: filename });
  } catch (e) {
    const msg = String((e as Error)?.message || e);
    if (!/cancel/i.test(msg)) throw e;
  }
}
