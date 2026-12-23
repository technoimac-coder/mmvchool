import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { DocumentWorkflow, DocumentWorkflowSigner } from '../types';
import { overlayOriginalPdf, rebuildRenderedPdf } from './document-pdf-export';

type TextAnnotation = NonNullable<DocumentWorkflowSigner['textAnnotations']>[number];

export function paintReceipt(context: CanvasRenderingContext2D, width: number, height: number, stamp: NonNullable<DocumentWorkflow['receiptStamp']>, pageWidth: number) {
  // PDF points are 1/72 inch. Keep physical dimensions independent of render resolution.
  const scale=width/pageWidth, pointsPerCm=72/2.54;
  const w=5*pointsPerCm*scale,h=3*pointsPerCm*scale;
  const x=width-w-0.5*pointsPerCm*scale,y=0.35*pointsPerCm*scale;
  context.save(); context.strokeStyle='#173b9c';context.fillStyle='#173b9c';context.lineWidth=Math.max(1,width/1000);
  context.strokeRect(x,y,w,h);context.textAlign='left';context.textBaseline='top';
  context.font=`${16*scale}px "TH SarabunPSK", sans-serif`;
  const thaiDigits=(value:string)=>value.replace(/[0-9]/g,digit=>'๐๑๒๓๔๕๖๗๘๙'[Number(digit)]);
  const date=new Date(`${stamp.date}T00:00:00`).toLocaleDateString('th-TH-u-nu-thai',{day:'numeric',month:'long',year:'numeric'});
  const time=stamp.time?`${thaiDigits(stamp.time.slice(0,5).replace(':','.'))} น.`:'—';
  const left=x+w*0.04;
  context.fillText('โรงเรียนมกุฎเมืองราชวิทยาลัย',left,y+h*0.04,w*0.92);
  context.textBaseline='alphabetic';
  [['เลขรับที่',thaiDigits(stamp.receiptNo)],['วันที่',date],['เวลา',time]].forEach(([label,value],index)=>{
    const rowY=y+h*(0.23+index*0.23);
    const baseline=rowY+16*scale;
    const valueX=left+context.measureText(label+' ').width;
    context.fillText(label,left,baseline);
    context.fillText(value,valueX,baseline,Math.max(1,x+w*0.96-valueX));
    const underlineY=baseline+(context.measureText(value).actualBoundingBoxDescent||0)+0.75*scale;
    context.beginPath();context.setLineDash([width*0.001,width*0.002]);
    context.moveTo(valueX,underlineY);context.lineTo(x+w*0.96,underlineY);context.stroke();
  });
  context.restore();
}

function decodeBase64DataUrl(dataUrl: string): Uint8Array {
  const encoded = dataUrl.split(',')[1] || '';
  const binary = atob(encoded);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

export async function renderSignedDocument(pdf: PDFDocumentProxy, item: DocumentWorkflow) {
    const isEoffice = item.id.startsWith('EO-');
    await document.fonts.load('16pt "TH SarabunPSK"');
    await document.fonts.load('bold 16pt "TH SarabunPSK"');
    const signedSigners = item.signers.filter(signer => signer.status === 'signed' || signer.status === 'rejected');
    const renderPage = async (pageNumber: number, includeOriginal = false) => {
      const page = await pdf.getPage(pageNumber);
      const signaturePlacements = (signer: DocumentWorkflowSigner) => signer.placements?.length ? signer.placements : signer.placement ? [signer.placement] : [];
      const annotationsFor = (signer: DocumentWorkflowSigner): TextAnnotation[] => signer.textAnnotations?.length ? signer.textAnnotations : signer.comment ? [{ text: signer.comment, placement: signer.textPlacement || (!signer.commentImage ? signer.commentPlacement : undefined) || (signer.placement ? { ...signer.placement, y: Math.max(0, signer.placement.y - 0.07), height: 0.06, fontSize: 16 } : { page: 0, x: 0, y: 0, width: 0, height: 0 }) }] : [];
      const hasPageMarks = (pageNumber === 1 && item.receiptStamp) || signedSigners.some(signer => signaturePlacements(signer).some(p => p.page === pageNumber) || annotationsFor(signer).some(a => a.placement.page === pageNumber) || signer.returnInkPages?.some(ink => ink.page === pageNumber) || (signer.commentImage && signer.commentPlacement?.page === pageNumber) || ((signer.checkmarks?.noted || signer.checkmarks?.approved) && signer.checkmarksPlacement?.page === pageNumber));
      if (!hasPageMarks && !includeOriginal) return null;
      // Render only transparent additions at up to 288 dpi. Original PDF content
      // stays untouched, so zooming/printing never downsamples its text or images.
      const physicalPage = page.getViewport({ scale: 1 });
      const scale = Math.min(4, 4096 / Math.max(physicalPage.width, physicalPage.height));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('สร้างไฟล์ PDF ไม่สำเร็จ');
      context.clearRect(0, 0, canvas.width, canvas.height);
      if (includeOriginal) await page.render({ canvas, canvasContext: context, viewport }).promise;
      if (pageNumber === 1 && item.receiptStamp) paintReceipt(context,canvas.width,canvas.height,item.receiptStamp,physicalPage.width);
      for (const signer of signedSigners.filter(s => s.signatureData?.startsWith('data:image/png;base64,'))) {
        const signature = new Image();
        await new Promise<void>((resolve, reject) => { signature.onload = () => resolve(); signature.onerror = () => reject(new Error('อ่านลายเซ็นไม่สำเร็จ')); signature.src = signer.signatureData!; });
        const signaturePlacements = (signer.placements?.length ? signer.placements : signer.placement ? [signer.placement] : []).filter(placement => placement.page === pageNumber);
        for (const placement of signaturePlacements) context.drawImage(signature, placement.x * canvas.width, placement.y * canvas.height, placement.width * canvas.width, placement.height * canvas.height);
        const placement = signaturePlacements[0];
        const fontSize = Math.max(12, Math.round(canvas.width * 0.014));
        context.font = `${fontSize}px Arial, sans-serif`;
        context.fillStyle = isEoffice ? '#173b9c' : '#263238';
        context.textAlign = 'left';
        if (signer.commentImage && (signer.commentPlacement ? signer.commentPlacement.page === pageNumber : placement)) {
          const commentSignature = new Image();
          await new Promise<void>((resolve, reject) => { commentSignature.onload = () => resolve(); commentSignature.onerror = () => reject(new Error('อ่านลายมือไม่สำเร็จ')); commentSignature.src = signer.commentImage!; });
          const cp = signer.commentPlacement || { ...placement!, y: Math.max(0, placement!.y - 0.07), height: 0.06, width: 0.52 };
          context.drawImage(commentSignature, cp.x * canvas.width, cp.y * canvas.height, cp.width * canvas.width, cp.height * canvas.height);
        }
        if ((signer.checkmarks?.noted || signer.checkmarks?.approved) && (signer.checkmarksPlacement ? signer.checkmarksPlacement.page === pageNumber : placement)) {
          const mp = signer.checkmarksPlacement || { ...placement!, y: Math.min(1 - 0.05, placement!.y + placement!.height + 0.01), width: 0.05, height: 0.05 };
          context.fillText('✔', mp.x * canvas.width, Math.min(canvas.height - fontSize, mp.y * canvas.height + fontSize));
        }
      }
      for (const signer of signedSigners) {
        for (const ink of (signer.returnInkPages || []).filter(value => value.page === pageNumber)) {
          const inkImage = new Image();
          await new Promise<void>((resolve, reject) => { inkImage.onload = () => resolve(); inkImage.onerror = () => reject(new Error('อ่านรอยปากกาไม่สำเร็จ')); inkImage.src = ink.image; });
          context.drawImage(inkImage, 0, 0, canvas.width, canvas.height);
        }
        const annotations = annotationsFor(signer);
        for (const annotation of annotations.filter(value => value.placement.page === pageNumber)) {
          const tp = annotation.placement;
          const commentSize = Math.max(8, Math.min(32, tp.fontSize ?? 16));
          const exportSize=commentSize*canvas.width/physicalPage.width;
          context.font = `${(annotation.bold ?? isEoffice) ? 'bold ' : ''}${exportSize}px "TH SarabunPSK", "Sarabun", sans-serif`;
          context.fillStyle = annotation.color ?? (isEoffice ? '#173b9c' : '#263238');
          const textAlign = tp.textAlign ?? 'left';
          const textX = textAlign === 'right' ? (tp.x + tp.width) * canvas.width : textAlign === 'center' ? (tp.x + tp.width / 2) * canvas.width : tp.x * canvas.width;
          context.textAlign = textAlign;
          annotation.text.slice(0, 500).split(/\r?\n/).forEach((line, lineIndex) => context.fillText(line, textX, Math.min(canvas.height - exportSize, tp.y * canvas.height + exportSize * (isEoffice?1:1.35) + lineIndex * exportSize * (isEoffice?1.05:1.15))));
        }
      }
      const png = decodeBase64DataUrl(canvas.toDataURL('image/png'));
      // Release each canvas before exporting the next page on mobile devices.
      canvas.width = 0;
      canvas.height = 0;
      return { png, viewBox: physicalPage.viewBox, rotation: physicalPage.rotation };
    };
    return overlayOriginalPdf(await pdf.getData(), renderPage, () =>
      rebuildRenderedPdf(pdf.numPages, pageNumber => renderPage(pageNumber, true)));
}
