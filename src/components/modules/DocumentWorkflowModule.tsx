'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock3, FileSignature, FileText, Inbox, LayoutGrid, Plus, RotateCcw, Search, Send } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { documentWorkflowsApi } from '../../lib/api';
import type { DocumentWorkflow, DocumentWorkflowTopic } from '../../types';
import { DocumentSigningViewer } from '../DocumentSigningViewer';
import { DocumentSubmissionModal } from '../DocumentSubmissionModal';
import { lessonPlanTopicLabel } from '../../lib/lessonPlanTopicLabel';
import { DocumentRevisionNotice } from '../DocumentRevisionNotice';
import { useAcademicPeriodSelection } from '../../lib/useAcademicPeriodSelection';

const topics: Array<[DocumentWorkflowTopic, string]> = [
  ['lesson_plan_before', 'แผนการสอน (ก่อนบันทึกหลังแผน)'],
  ['lesson_plan', 'แผนการสอน (หลังบันทึกหลังแผน)'],
  ['learner_quality', 'รายงานพัฒนาคุณภาพผู้เรียน'],
  ['course_plan', 'โครงการสอน'],
  ['classroom_research', 'วิจัยในชั้นเรียน'],
  ['plc_setup', 'บันทึกจัดตั้งกลุ่ม PLC'],
  ['plc', 'รายงานกิจกรรมชุมนุมการเรียนรู้ทางวิชาชีพ PLC'],
  ['substitute_report', 'รายงานการจัดสอนแทน'],
  ['innovation_report', 'รายงานนวัตกรรม'],
  ['id_plan', 'ID PLAN'],
  ['sar', 'SAR รายบุคคล'],
  ['pa_agreement', 'ข้อตกลงในการพัฒนางาน (PA)'],
  ['other', 'อื่น ๆ'],
];

const topicLabel = (topic: DocumentWorkflowTopic, year = '', semester = '') => lessonPlanTopicLabel(topic, topics.find(([value]) => value === topic)?.[1] || topic, year, semester);

type DocumentView = 'all' | 'waiting_for_me' | 'in_progress' | 'completed' | 'rejected';
type DocumentTopicFilter = 'all' | DocumentWorkflowTopic;

const isWaitingForUser = (item: DocumentWorkflow, userId: string) => item.signers.some(
  signer => signer.userId === userId && signer.step === item.currentStep && signer.status === 'pending',
);

function documentStatus(item: DocumentWorkflow, userId: string) {
  if (item.topic === 'plc_setup' && item.signers.length === 0) return { label: 'ส่งแล้ว · ไม่ต้องลงนาม', className: 'bg-emerald-50 text-emerald-700' };
  if (item.status === 'completed') return { label: 'เสร็จสิ้น', className: 'bg-emerald-50 text-emerald-700' };
  if (item.status === 'rejected') return { label: 'ส่งกลับแก้ไข', className: 'bg-rose-50 text-rose-700' };
  const waitingForMe = isWaitingForUser(item, userId);
  return waitingForMe
    ? { label: 'รอฉันเซ็น', className: 'bg-amber-100 text-amber-800' }
    : { label: `รอขั้นที่ ${item.currentStep}`, className: 'bg-indigo-50 text-indigo-700' };
}

function DocumentFolder({ title, description, icon, items, userId, emptyText, fallbackAcademicYear, fallbackSemester, onSelect, groupBatches = false }: {
  title: string; description: string; icon: React.ReactNode; items: DocumentWorkflow[]; userId: string; emptyText: string; fallbackAcademicYear: string; fallbackSemester: string; onSelect: (item: DocumentWorkflow) => void; groupBatches?: boolean;
}) {
  const groups = topics.flatMap(([topic, label]) => {
    const grouped = new Map<string, DocumentWorkflow[]>();
    items.filter(item => item.topic === topic)
      .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())
      .forEach(item => {
        const periodLabel = lessonPlanTopicLabel(topic, label, item.academicYear || fallbackAcademicYear, item.semester || fallbackSemester);
        grouped.set(periodLabel, [...(grouped.get(periodLabel) || []), item]);
      });
    return [...grouped].map(([periodLabel, groupedItems]) => ({ key: topic + ':' + periodLabel, label: periodLabel, items: groupedItems }));
  });
  return <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
    <div className="flex items-start justify-between gap-3"><div className="flex gap-2"><span className="mt-0.5 rounded-lg bg-white p-2 text-indigo-600 shadow-sm">{icon}</span><div><h3 className="font-bold text-slate-800">{title}</h3><p className="text-xs text-slate-500">{description}</p></div></div><span className="rounded-full bg-white px-2.5 py-1 text-xs font-bold text-slate-600 shadow-sm">{items.length} ไฟล์</span></div>
    {groups.length === 0 ? <p className="py-8 text-center text-sm text-slate-400">{emptyText}</p> : <div className="mt-3 space-y-4">{groups.map(group => <div key={group.key}>
      <div className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-700"><FileText className="h-4 w-4 text-indigo-500" /><span>{group.label}</span><span className="text-xs font-normal text-slate-400">({group.items.length})</span></div>
      <div className="space-y-2">{(() => {
        const batches = new Map<string, DocumentWorkflow[]>();
        group.items.forEach(item => {
          const key = groupBatches && item.batchId ? `batch:${item.createdBy}:${item.batchId}` : `file:${item.id}`;
          batches.set(key, [...(batches.get(key) || []), item]);
        });
        return [...batches].map(([key, files]) => {
          const orderedFiles = [...files].sort((left, right) => {
            const leftOrder = left.batchOrder || 0;
            const rightOrder = right.batchOrder || 0;
            if (leftOrder || rightOrder) return (leftOrder || Number.MAX_SAFE_INTEGER) - (rightOrder || Number.MAX_SAFE_INTEGER);
            return left.fileName.localeCompare(right.fileName, 'th', { numeric: true, sensitivity: 'base' });
          });
          return <div key={key} className={orderedFiles.length > 1 ? 'rounded-xl border border-indigo-200 bg-indigo-50/50 p-3' : ''}>
            {orderedFiles.length > 1 && <div className="mb-2 text-sm font-bold text-indigo-900">ชุดเอกสารจาก {orderedFiles[0].createdByName} · {orderedFiles.length} ไฟล์ <span className="text-xs font-normal">(เรียงตามลำดับที่ผู้ส่งเลือก)</span></div>}
            <div className="space-y-2">{orderedFiles.map(item => { const status = documentStatus(item, userId); return <button type="button" key={item.id} onClick={() => onSelect(item)} className="w-full rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-indigo-400 hover:bg-indigo-50/30"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><div className="truncate font-semibold text-slate-800">{item.title}</div><div className="mt-1 truncate text-xs text-slate-500">ไฟล์: {item.fileName}</div><DocumentRevisionNotice item={item} /><div className="mt-1 text-xs text-slate-400">ผู้ส่ง {item.createdByName} · {new Date(item.createdAt).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })}</div><div className="mt-1 text-[11px] font-semibold text-indigo-500">{item.topic === 'classroom_research' || item.topic === 'pa_agreement' ? topicLabel(item.topic, item.academicYear || fallbackAcademicYear, item.semester || fallbackSemester) : 'ภาคเรียน ' + (item.semester || fallbackSemester) + '/' + (item.academicYear || fallbackAcademicYear)}</div></div><span className={`shrink-0 rounded-full px-2 py-1 text-xs font-bold ${status.className}`}>{status.label}</span></div></button>; })}</div>
          </div>;
        });
      })()}</div>
    </div>)}</div>}
  </div>;
}

export const DocumentWorkflowModule: React.FC = () => {
  const { users, currentUser, academicPeriod, addToast } = useApp();
  const [items, setItems] = useState<DocumentWorkflow[]>([]);
  const [selected, setSelected] = useState<DocumentWorkflow | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [documentSearch, setDocumentSearch] = useState('');
  const [documentView, setDocumentView] = useState<DocumentView>('all');
  const [topicFilter, setTopicFilter] = useState<DocumentTopicFilter>('all');
  const [archiveProgress, setArchiveProgress] = useState('');
  const [backupYears, setBackupYears] = useState<string[]>([]);
  const canBackUpAllStaff = currentUser.role === 'admin';
  const canExportArchive = ['admin', 'academic_affairs', 'director', 'deputy_personnel', 'deputy_budget', 'deputy_general'].includes(currentUser.role);
  const { academicYear: selectedAcademicYear, semester: selectedSemester, setAcademicYear: setFilterAcademicYear, setSemester: setFilterSemester } = useAcademicPeriodSelection(academicPeriod);

  const exportSemester = async () => {
    if (!canExportArchive || archiveProgress || selectedAcademicYear === 'all' || selectedSemester === 'all') return;
    setArchiveProgress('กำลังโหลดทะเบียนเอกสาร');
    try {
      const { exportDocumentSemester } = await import('../../lib/document-semester-archive');
      const result = await exportDocumentSemester(selectedAcademicYear, selectedSemester, setArchiveProgress, canBackUpAllStaff);
      if (result.failures || result.unmatched) {
        addToast(`ดาวน์โหลด ZIP แล้ว พบไฟล์ที่ส่งออกไม่สำเร็จ ${result.failures} รายการ และภาคเรียนไม่ครบ ${result.unmatched} รายการ กรุณาตรวจทะเบียน Excel`, 'error');
      } else {
        addToast(`ดาวน์โหลด ZIP สำเร็จ ${result.count} รายการ กรุณาตรวจไฟล์และทะเบียน Excel`, 'success');
      }
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'ส่งออกเอกสารไม่สำเร็จ', 'error');
    } finally {
      setArchiveProgress('');
    }
  };

  useEffect(() => {
    let active = true;
    void documentWorkflowsApi.list(canExportArchive ? undefined : 'personal').then(data => {
      if (active) setItems(data);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [currentUser.id, canExportArchive]);
  useEffect(() => {
    if (!canBackUpAllStaff) return;
    let active = true;
    void documentWorkflowsApi.list('academic_backup').then(documents => {
      if (active) setBackupYears(documents.flatMap(item => item.academicYear ? [item.academicYear] : []));
    }).catch(() => undefined);
    return () => { active = false; };
  }, [currentUser.id, canBackUpAllStaff]);
  const openCurrentDocument = async (item: DocumentWorkflow) => {
    if (openingId) return;
    setOpeningId(item.id);
    try {
      const [latest, current] = await Promise.all([documentWorkflowsApi.list(canExportArchive ? undefined : 'personal'), documentWorkflowsApi.get(item.id)]);
      setItems(latest);
      setSelected(current);
    } catch {
      addToast('โหลดข้อมูลเอกสารล่าสุดไม่สำเร็จ กรุณาลองใหม่', 'error');
    } finally {
      setOpeningId(null);
    }
  };
  const personalItems = useMemo(() => items.filter(item => !item.deletedAt && (item.createdBy === currentUser.id
    || item.signers.some(signer => signer.userId === currentUser.id))), [items, currentUser.id]);
  const academicYears = useMemo(() => Array.from(new Set([
    academicPeriod.academicYear,
    ...(canBackUpAllStaff ? backupYears : []),
    ...(canExportArchive ? items : personalItems).map(item => item.academicYear).filter((year): year is string => Boolean(year)),
  ])).sort((left, right) => right.localeCompare(left)), [canExportArchive, canBackUpAllStaff, backupYears, items, personalItems, academicPeriod.academicYear]);
  const periodItems = useMemo(() => personalItems.filter(item => {
    const itemYear = item.academicYear || academicPeriod.academicYear;
    const itemSemester = item.semester || academicPeriod.semester;
    return (selectedAcademicYear === 'all' || itemYear === selectedAcademicYear)
      && (selectedSemester === 'all' || itemSemester === selectedSemester);
  }), [personalItems, selectedAcademicYear, selectedSemester, academicPeriod.academicYear, academicPeriod.semester]);
  const pending = useMemo(() => periodItems.filter(item => isWaitingForUser(item, currentUser.id)), [periodItems, currentUser.id]);
  const searchedItems = useMemo(() => {
    const query = documentSearch.trim().toLocaleLowerCase();
    if (!query) return periodItems;
    return periodItems.filter(item => `${item.title} ${item.fileName} ${item.createdByName} ${topicLabel(item.topic, item.academicYear || academicPeriod.academicYear, item.semester || academicPeriod.semester)}`.toLocaleLowerCase().includes(query));
  }, [periodItems, documentSearch, academicPeriod.academicYear, academicPeriod.semester]);
  const categoryCounts = useMemo<Record<DocumentView, number>>(() => ({
    all: periodItems.length,
    waiting_for_me: pending.length,
    in_progress: periodItems.filter(item => item.status !== 'completed' && item.status !== 'rejected' && !isWaitingForUser(item, currentUser.id)).length,
    completed: periodItems.filter(item => item.status === 'completed').length,
    rejected: periodItems.filter(item => item.status === 'rejected').length,
  }), [periodItems, pending.length, currentUser.id]);
  const documentCategories: Array<{ value: DocumentView; label: string; icon: React.ReactNode; activeClass: string }> = [
    { value: 'all', label: 'เอกสารทั้งหมด', icon: <LayoutGrid className="h-4 w-4" />, activeClass: 'border-indigo-200 bg-indigo-50 text-indigo-700' },
    { value: 'waiting_for_me', label: 'รอฉันลงนาม', icon: <FileSignature className="h-4 w-4" />, activeClass: 'border-amber-200 bg-amber-50 text-amber-700' },
    { value: 'in_progress', label: 'กำลังดำเนินการ', icon: <Clock3 className="h-4 w-4" />, activeClass: 'border-blue-200 bg-blue-50 text-blue-700' },
    { value: 'completed', label: 'เสร็จสิ้น', icon: <CheckCircle2 className="h-4 w-4" />, activeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700' },
    { value: 'rejected', label: 'ส่งกลับแก้ไข', icon: <RotateCcw className="h-4 w-4" />, activeClass: 'border-rose-200 bg-rose-50 text-rose-700' },
  ];
  const statusFilteredItems = useMemo(() => searchedItems.filter(item => {
    if (documentView === 'all') return true;
    if (documentView === 'waiting_for_me') return isWaitingForUser(item, currentUser.id);
    if (documentView === 'in_progress') return item.status !== 'completed' && item.status !== 'rejected' && !isWaitingForUser(item, currentUser.id);
    return item.status === documentView;
  }), [searchedItems, documentView, currentUser.id]);
  const topicCounts = useMemo(() => Object.fromEntries([
    ['all', statusFilteredItems.length],
    ...topics.map(([value]) => [value, statusFilteredItems.filter(item => item.topic === value).length]),
  ]) as Record<DocumentTopicFilter, number>, [statusFilteredItems]);
  const visibleItems = useMemo(
    () => topicFilter === 'all' ? statusFilteredItems : statusFilteredItems.filter(item => item.topic === topicFilter),
    [statusFilteredItems, topicFilter],
  );
  const uploadedByMe = useMemo(() => visibleItems.filter(item => item.createdBy === currentUser.id), [visibleItems, currentUser.id]);
  const assignedToMe = useMemo(() => {
    const isAssigned = (item: DocumentWorkflow) => item.createdBy !== currentUser.id && item.signers.some(signer => signer.userId === currentUser.id);
    const matches = visibleItems.filter(isAssigned);
    const batches = new Set(matches.filter(item => item.batchId).map(item => `${item.createdBy}:${item.batchId}`));
    return periodItems.filter(item => isAssigned(item) && (matches.some(match => match.id === item.id) || (!!item.batchId && batches.has(`${item.createdBy}:${item.batchId}`))));
  }, [visibleItems, periodItems, currentUser.id]);
  const sentToAcademicAffairs = useMemo(() => visibleItems.filter(item => item.status === 'completed'), [visibleItems]);
  return <div className="space-y-6">
    <div className="flex flex-col justify-between gap-4 rounded-2xl bg-gradient-to-r from-indigo-700 via-violet-600 to-purple-700 p-5 text-white shadow-lg shadow-indigo-200/50 md:flex-row md:items-center sm:p-6">
      <div><div className="mb-1 flex items-start gap-2"><FileSignature className="h-7 w-7 shrink-0 text-indigo-100" /><h1 className="text-lg font-extrabold sm:text-xl">ส่งเอกสารและลงนามออนไลน์</h1></div><p className="text-sm text-indigo-100">ส่งต่อเอกสารตามลำดับ ลงนามในระบบ และจัดเก็บเป็นแฟ้มประวัติที่ตรวจสอบย้อนหลังได้</p></div>
      <button type="button" onClick={() => setShowCreateModal(true)} className="flex shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-5 py-2.5 font-bold text-indigo-700 shadow-sm transition hover:bg-indigo-50"><Plus className="h-5 w-5" />ส่งเอกสารใหม่</button>
    </div>

    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      <DocumentSummary label="เอกสารในรอบที่เลือก" value={`${periodItems.length} รายการ`} icon={<FileText className="h-6 w-6" />} tone="indigo" />
      <DocumentSummary label="รอฉันตรวจและลงนาม" value={`${pending.length} รายการ`} icon={<FileSignature className="h-6 w-6" />} tone="amber" />
      <DocumentSummary label="เอกสารที่ฉันส่ง" value={`${periodItems.filter(item => item.createdBy === currentUser.id).length} รายการ`} icon={<Send className="h-6 w-6" />} tone="violet" />
    </div>

    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-indigo-100 bg-indigo-50/60 p-3 md:flex-row md:items-center">
        <div><p className="text-xs font-bold text-indigo-700">รอบจัดเก็บเอกสาร</p><p className="text-xs text-slate-500">เอกสารใหม่บันทึกอัตโนมัติในภาคเรียน {academicPeriod.semester}/{academicPeriod.academicYear}</p></div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <select aria-label="เลือกปีการศึกษาเอกสาร" value={selectedAcademicYear} onChange={event => setFilterAcademicYear(event.target.value)} className="rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-indigo-500">
            <option value="all">ทุกปีการศึกษา</option>
            {academicYears.map(year => <option key={year} value={year}>ปีการศึกษา {year}</option>)}
          </select>
          <select aria-label="เลือกภาคเรียนเอกสาร" value={selectedSemester} onChange={event => setFilterSemester(event.target.value as 'all' | '1' | '2')} className="rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-indigo-500">
            <option value="all">ทุกภาคเรียน</option><option value="1">ภาคเรียนที่ 1</option><option value="2">ภาคเรียนที่ 2</option>
          </select>
        </div>
      </div>
      {canExportArchive && <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={exportSemester} disabled={Boolean(archiveProgress) || selectedAcademicYear === 'all' || selectedSemester === 'all'} className="rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-bold text-indigo-700 disabled:opacity-50">
          {canBackUpAllStaff ? 'ดาวน์โหลด ZIP เอกสารจบงานของทุกคน' : 'ส่งออก ZIP เอกสารที่จบงานแล้ว'}
        </button>
        <span className="text-xs text-slate-600" role="status">{archiveProgress || (canBackUpAllStaff
          ? 'เลือกปีการศึกษาและภาคเรียนเพื่อสำรองเอกสารจบงานของบุคลากรทุกคน'
          : 'เลือกปีการศึกษาและภาคเรียนเพื่อส่งออกเอกสารที่คุณมีสิทธิ์เข้าถึง')}</span>
      </div>}
      <div className="flex flex-col justify-between gap-3 xl:flex-row xl:items-center">
        <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-2">
          <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="หมวดหมู่เอกสารลงนาม">
            {documentCategories.map(category => <button
              key={category.value}
              type="button"
              role="tab"
              aria-selected={documentView === category.value}
              onClick={() => setDocumentView(category.value)}
              className={`flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${documentView === category.value ? `${category.activeClass} shadow-sm` : 'border-transparent bg-white text-slate-500 hover:border-slate-200 hover:text-slate-700'}`}
            >
              {category.icon}<span>{category.label}</span><span className={`rounded-full px-1.5 py-0.5 text-[10px] ${documentView === category.value ? 'bg-white/80' : 'bg-slate-100 text-slate-500'}`}>{categoryCounts[category.value]}</span>
            </button>)}
          </div>
        </div>
        <div className="grid w-full gap-2 sm:grid-cols-[minmax(180px,0.8fr)_minmax(260px,1.2fr)] xl:max-w-xl">
          <label className="relative">
            <FileText className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-violet-500" />
            <span className="sr-only">ชนิดเอกสาร</span>
            <select aria-label="เลือกชนิดเอกสาร" value={topicFilter} onChange={(event) => setTopicFilter(event.target.value as DocumentTopicFilter)} className="w-full appearance-none rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-8 text-sm font-semibold text-slate-700 outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-100">
              {([['all', 'ทุกชนิด'] as const, ...topics] as Array<[DocumentTopicFilter, string]>).map(([value, label]) => <option key={value} value={value}>{value === 'all' ? label : topicLabel(value, selectedAcademicYear, selectedSemester)} ({topicCounts[value]})</option>)}
            </select>
          </label>
          <div className="relative"><Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" /><input className="w-full rounded-xl border border-slate-200 p-2.5 pl-9 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" placeholder="ค้นหาชื่อเรื่อง ไฟล์ ผู้ส่ง หรือประเภท" value={documentSearch} onChange={(event) => setDocumentSearch(event.target.value)} /></div>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <DocumentFolder title="เอกสารที่ฉันต้องตรวจและลงนาม" description="ไฟล์ที่ส่งพร้อมกันแสดงเป็นชุดเดียวกัน รวมไฟล์อื่นในชุดแม้สถานะต่างกัน" groupBatches icon={<Inbox className="h-5 w-5" />} items={assignedToMe} userId={currentUser.id} emptyText={documentSearch || topicFilter !== 'all' ? 'ไม่พบเอกสารในชนิดที่เลือก' : 'ไม่มีเอกสารที่ส่งมาให้ฉัน'} fallbackAcademicYear={academicPeriod.academicYear} fallbackSemester={academicPeriod.semester} onSelect={openCurrentDocument} />
        <DocumentFolder title="เอกสารที่ฉันอัปโหลดและส่งต่อ" description="ติดตามสถานะไฟล์ที่ฉันเป็นผู้ส่งและตรวจสอบย้อนหลัง" icon={<Send className="h-5 w-5" />} items={uploadedByMe} userId={currentUser.id} emptyText={documentSearch || topicFilter !== 'all' ? 'ไม่พบเอกสารในชนิดที่เลือก' : 'ยังไม่มีเอกสารที่ฉันอัปโหลด'} fallbackAcademicYear={academicPeriod.academicYear} fallbackSemester={academicPeriod.semester} onSelect={openCurrentDocument} />
        {currentUser.role === 'academic_affairs' && <DocumentFolder title="เอกสารที่ส่งต่อฝ่ายวิชาการ" description="เอกสารที่ลงนามครบทุกคนแล้ว พร้อมจัดเก็บและตรวจสอบย้อนหลัง" icon={<CheckCircle2 className="h-5 w-5" />} items={sentToAcademicAffairs} userId={currentUser.id} emptyText="ยังไม่มีเอกสารที่ส่งต่อฝ่ายวิชาการ" fallbackAcademicYear={academicPeriod.academicYear} fallbackSemester={academicPeriod.semester} onSelect={openCurrentDocument} />}
      </div>
    </section>

    {showCreateModal && <DocumentSubmissionModal users={users} currentUser={currentUser} academicYear={academicPeriod.academicYear} semester={academicPeriod.semester} topics={topics} onClose={() => setShowCreateModal(false)} notify={addToast} onCreated={item => setItems(previous => [item, ...previous.filter(existing => existing.id !== item.id)])} />}
    {selected && <DocumentSigningViewer item={selected} userId={currentUser.id} onClose={() => setSelected(null)} onSaved={(updated) => { setItems((previous) => previous.map((x) => x.id === updated.id ? updated : x)); window.dispatchEvent(new Event('workflow-task-changed')); setSelected(null); addToast(updated.deletedAt ? 'ลบเอกสารแล้ว หากต้องการส่งอีก ให้ส่งเอกสารใหม่' : 'ดำเนินการเอกสารเรียบร้อย', 'success'); }} />}
  </div>;
};

function DocumentSummary({ label, value, icon, tone }: { label: string; value: string; icon: React.ReactNode; tone: 'indigo' | 'amber' | 'violet' }) {
  const colors = tone === 'amber' ? 'bg-amber-50 text-amber-600' : tone === 'violet' ? 'bg-violet-50 text-violet-600' : 'bg-indigo-50 text-indigo-600';
  return <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div><p className="text-xs font-medium text-slate-500">{label}</p><p className="mt-1 text-2xl font-extrabold text-slate-800">{value}</p></div><span className={`flex h-12 w-12 items-center justify-center rounded-xl ${colors}`}>{icon}</span></div>;
}
