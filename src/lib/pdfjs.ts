import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import workerSource from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?raw";
import type { PageInfo } from "../types";

export type PDFDoc = pdfjs.PDFDocumentProxy;

let ready = false;
function init() {
  if (ready) return;
  const blob = new Blob([workerSource], { type: "text/javascript" });
  pdfjs.GlobalWorkerOptions.workerSrc = URL.createObjectURL(blob);
  ready = true;
}

export async function loadPdf(bytes: Uint8Array): Promise<PDFDoc> {
  init();
  const task = pdfjs.getDocument({
    data: bytes.slice(), // pdf.js transfers (detaches) the buffer
    wasmUrl: new URL("./wasm/", document.baseURI).href,
    isEvalSupported: false,
  });
  return task.promise;
}

export async function readPageInfos(doc: PDFDoc): Promise<PageInfo[]> {
  const out: PageInfo[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const p = await doc.getPage(i);
    const vp = p.getViewport({ scale: 1 });
    const v = p.view as number[];
    out.push({
      w: vp.width,
      h: vp.height,
      rotation: ((p.rotate % 360) + 360) % 360,
      view: [v[0], v[1], v[2], v[3]],
    });
    p.cleanup();
  }
  return out;
}

export async function renderToCanvas(
  doc: PDFDoc,
  pageIndex: number,
  scale: number
): Promise<HTMLCanvasElement> {
  const page = await doc.getPage(pageIndex + 1);
  const vp = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(vp.width));
  canvas.height = Math.max(1, Math.floor(vp.height));
  await page.render({ canvas, viewport: vp }).promise;
  return canvas;
}

export async function renderThumb(doc: PDFDoc): Promise<string> {
  const page = await doc.getPage(1);
  const base = page.getViewport({ scale: 1 });
  const canvas = await renderToCanvas(doc, 0, 240 / base.width);
  return canvas.toDataURL("image/jpeg", 0.7);
}

export function isCancel(e: unknown) {
  return (
    !!e &&
    typeof e === "object" &&
    (e as { name?: string }).name === "RenderingCancelledException"
  );
}
