import { ApiError, documentWorkflowsApi } from './api';
import { saveDocumentBlob } from './document-reader';
import { renderSignedDocument } from './signed-document-pdf';

function archiveName(value: string) {
  return value.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim().replace(/[. ]+$/, '').slice(0, 100) || '_';
}

async function retryArchiveRead<T>(read: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await read();
    } catch (error) {
      const temporary = error instanceof TypeError || (error instanceof ApiError && [408, 429, 500, 502, 503, 504].includes(error.status));
      if (!temporary || attempt === 2) throw error;
      await new Promise(resolve => setTimeout(resolve, 750 * (attempt + 1)));
    }
  }
}

export async function exportDocumentSemester(year: string, semester: string, onProgress: (message: string) => void, academicBackup = false, reportOnly = false) {
  const [{ default: JSZip }, { Workbook }, pdfjs, items] = await Promise.all([
    import('jszip'), import('exceljs'), import('pdfjs-dist'), documentWorkflowsApi.list(academicBackup ? 'academic_backup' : undefined),
  ]);
  const documents = items.filter(item => item.status === 'completed' && !item.deletedAt
    && item.academicYear === year && item.semester === semester);
  if (!documents.length) throw new Error('ไม่มีเอกสารที่จบงานแล้วในภาคเรียนที่เลือก');

  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  const zip = new JSZip();
  const workbook = new Workbook();
  const sheet = workbook.addWorksheet('ทะเบียนเอกสาร', { views: [{ state: 'frozen', ySplit: 1 }] });
  const headers = ['รหัสเอกสาร', 'ชื่อเรื่อง', 'ชื่อผู้ส่ง', 'รหัสผู้ส่ง', 'ปีการศึกษา', 'ภาคเรียน', 'วันที่ส่ง', 'ชุดเอกสาร', 'PDF ลงนาม', 'ไฟล์แนบต้นฉบับ', 'ผลตรวจ'];
  sheet.addRow(headers).font = { bold: true };
  sheet.columns.forEach((column, index) => { column.width = [32, 50, 30, 15, 14, 12, 24, 26, 58, 58, 35][index]; });
  sheet.autoFilter = { from: 'A1', to: 'K1' };

  let processed = 0;
  const failedDocuments: { id: string; title: string; reason: string }[] = [];
  for (const summary of documents) {
    onProgress(`กำลังจัดเตรียมเอกสาร ${++processed}/${documents.length}`);
    const row = [summary.id, summary.title, summary.createdByName, summary.createdBy, year, semester, summary.createdAt, summary.batchId || ''];
    try {
      const item = await retryArchiveRead(() => documentWorkflowsApi.get(summary.id, academicBackup));
      if (item.status !== 'completed' || item.academicYear !== year || item.semester !== semester) {
        throw new Error('สถานะหรือภาคเรียนเปลี่ยนระหว่างส่งออก');
      }
      const fileUrl = new URL(item.fileUrl, window.location.origin);
      if (fileUrl.origin !== window.location.origin || fileUrl.pathname !== '/api/document_workflows.php') {
        throw new Error('ไม่พบลิงก์ PDF ต้นฉบับที่ตรวจสอบได้');
      }
      const hasSignatures = item.signers.some(signer => signer.status === 'signed');
      if (hasSignatures && item.signers.some(signer => signer.status === 'signed'
          && (!signer.signatureData?.startsWith('data:image/png;base64,') || !(signer.placements?.length || signer.placement)))) {
        throw new Error('ข้อมูลลายเซ็นหรือตำแหน่งลงนามไม่ครบ');
      }
      if (!hasSignatures && item.signers.length) throw new Error('ไม่พบข้อมูลการลงนาม');

      fileUrl.searchParams.set('version', String(item.fileVersion ?? 1));
      if (academicBackup) fileUrl.searchParams.set('scope', 'academic_backup');
      const original = await retryArchiveRead(async () => {
        const response = await fetch(fileUrl, { credentials: 'same-origin', cache: 'no-store' });
        if (!response.ok) {
          const detail = await response.json().catch(() => null);
          throw new ApiError(detail?.message || `ดาวน์โหลดต้นฉบับไม่สำเร็จ (HTTP ${response.status})`, response.status);
        }
        return response.arrayBuffer();
      });
      const task = pdfjs.getDocument({ data: original.slice(0), isEvalSupported: false, cMapUrl: '/cmaps/', cMapPacked: true, standardFontDataUrl: '/standard_fonts/', wasmUrl: '/wasm/' });
      try {
        const pdf = await task.promise;
        const directory = `${archiveName(item.createdByName)} (${archiveName(item.createdBy)})/${archiveName(item.id)}`;
        const originalPath = `${directory}/ไฟล์แนบต้นฉบับ/${archiveName(item.fileName.replace(/\.pdf$/i, ''))}.pdf`;
        const signedPath = hasSignatures ? `${directory}/PDF ลงนามแล้ว.pdf` : '';
        const signed = hasSignatures ? await renderSignedDocument(pdf, item) : null;
        if (!reportOnly) {
          if (signed) zip.file(signedPath, signed);
          zip.file(originalPath, original);
        }
        sheet.addRow([...row, signedPath, originalPath, signed ? 'ครบ' : 'มีต้นฉบับ · รายการไม่มีผู้ลงนาม']);
      } finally {
        await task.destroy();
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'ส่งออกไม่สำเร็จ';
      failedDocuments.push({ id: summary.id, title: summary.title, reason });
      sheet.addRow([...row, '', '', reason]);
    }
  }
  const unmatched = items.filter(item => item.status === 'completed' && !item.deletedAt
    && (!item.academicYear || !item.semester));
  if (unmatched.length) {
    const review = workbook.addWorksheet('ภาคเรียนไม่ครบ');
    review.addRow(['รหัสเอกสาร', 'ชื่อเรื่อง', 'ชื่อผู้ส่ง', 'ปีการศึกษา', 'ภาคเรียน', 'หมายเหตุ']).font = { bold: true };
    for (const item of unmatched) review.addRow([item.id, item.title, item.createdByName, item.academicYear, item.semester, 'ตรวจรอบจัดเก็บก่อนส่งออก']);
  }
  const failures = failedDocuments.length;
  const suffix = failures || unmatched.length ? '-รอตรวจสอบ' : '';
  onProgress(reportOnly ? 'กำลังสร้างทะเบียน Excel' : 'กำลังสร้างทะเบียน Excel และ ZIP');
  const register = await workbook.xlsx.writeBuffer();
  const registerBlob = new Blob([register], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const registerName = `ทะเบียนเอกสาร-${year}-เทอม${semester}${suffix}.xlsx`;
  if (!reportOnly) {
    zip.file('ทะเบียนเอกสาร.xlsx', register);
    const archive = await zip.generateAsync({ type: 'blob' });
    saveDocumentBlob(archive, `เอกสารลงนาม-${year}-เทอม${semester}${suffix}.zip`);
  }
  return { count: documents.length, failures, unmatched: unmatched.length, failedDocuments, registerBlob, registerName };
}
