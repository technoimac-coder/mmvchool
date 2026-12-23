import { PDFDocument, degrees } from 'pdf-lib';

export interface DocumentPageOverlay {
  png: Uint8Array;
  /** The visible PDF box and rotation used by PDF.js for this overlay. */
  viewBox: number[];
  rotation: number;
}

/** Keep original page streams, fonts, images and forms; add only transparent marks. */
export async function overlayOriginalPdf(
  original: Uint8Array,
  renderOverlay: (pageNumber: number) => Promise<DocumentPageOverlay | null>,
  rebuild?: () => Promise<Uint8Array>,
): Promise<Uint8Array> {
  const document = await PDFDocument.load(original, { updateMetadata: false });
  let changed = false;
  let pages;
  try {
    pages = document.getPages();
  } catch (error) {
    if (rebuild && error instanceof TypeError && error.message.includes('.traverse is not a function')) {
      return rebuild();
    }
    throw error;
  }
  for (let index = 0; index < pages.length; index += 1) {
    const overlay = await renderOverlay(index + 1);
    if (!overlay) continue;
    const [left, bottom, right, top] = overlay.viewBox;
    const width = right - left, height = top - bottom;
    const rotation = ((overlay.rotation % 360) + 360) % 360;
    if (![left, bottom, right, top].every(Number.isFinite) || width <= 0 || height <= 0 || ![0, 90, 180, 270].includes(rotation)) {
      throw new Error('ไม่สามารถรักษาตำแหน่งหน้าต้นฉบับได้ กรุณาเปิดต้นฉบับแทน');
    }
    const image = await document.embedPng(overlay.png);
    const sideways = rotation === 90 || rotation === 270;
    pages[index].drawImage(image, {
      x: rotation === 90 || rotation === 180 ? right : left,
      y: rotation === 180 || rotation === 270 ? top : bottom,
      width: sideways ? height : width,
      height: sideways ? width : height,
      rotate: degrees(rotation),
    });
    changed = true;
  }
  return changed ? document.save({ updateFieldAppearances: false }) : original;
}

export async function rebuildRenderedPdf(
  pageCount: number,
  renderPage: (pageNumber: number) => Promise<DocumentPageOverlay | null>,
): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
    const rendered = await renderPage(pageNumber);
    if (!rendered) throw new Error('สร้างหน้าของ PDF ลงนามไม่สำเร็จ');
    const [left, bottom, right, top] = rendered.viewBox;
    const sideways = rendered.rotation % 180 !== 0;
    const width = sideways ? top - bottom : right - left;
    const height = sideways ? right - left : top - bottom;
    const page = document.addPage([width, height]);
    const image = await document.embedPng(rendered.png);
    page.drawImage(image, { x: 0, y: 0, width, height });
  }
  return document.save();
}
