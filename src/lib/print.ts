import { loadPdf, renderToCanvas } from "./pdfjs";
import { isNative, saveAndShareNative } from "./native";

/** Render a PDF to page images and open the browser print dialog. */
export async function printPdfBytes(bytes: Uint8Array) {
  if (isNative()) {
    // WebView has no window.print(); the Android share sheet offers "Print" for PDFs.
    await saveAndShareNative(new Blob([bytes as BlobPart], { type: "application/pdf" }), "print.pdf", "Print PDF");
    return;
  }
  const doc = await loadPdf(bytes);
  const root = document.createElement("div");
  root.id = "print-root";
  for (let i = 0; i < doc.numPages; i++) {
    const canvas = await renderToCanvas(doc, i, 2);
    const wrap = document.createElement("div");
    wrap.className = "print-page";
    const img = document.createElement("img");
    img.src = canvas.toDataURL("image/jpeg", 0.92);
    wrap.appendChild(img);
    root.appendChild(wrap);
  }
  document.body.appendChild(root);
  await Promise.all(
    Array.from(root.querySelectorAll("img")).map((im) =>
      im.decode().catch(() => undefined)
    )
  );
  const cleanup = () => {
    root.remove();
    window.removeEventListener("afterprint", cleanup);
  };
  window.addEventListener("afterprint", cleanup);
  // Safety net in case afterprint never fires
  setTimeout(cleanup, 10 * 60 * 1000);
  window.print();
}
