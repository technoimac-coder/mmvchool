'use client';

import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { PortfolioCategory, StaffPortfolio } from '../../types';
import { Award, Calendar, Eye, FileSpreadsheet, FileText, Filter, FolderOpen, Image as ImageIcon, Paperclip, Plus, Search, UserRound, X } from 'lucide-react';

const categoryInfo: Record<PortfolioCategory, { label: string; icon: string; color: string }> = {
  award: { label: 'รางวัล/ผลงาน', icon: '🏆', color: 'bg-amber-50 text-amber-800' },
  training: { label: 'อบรม', icon: '📚', color: 'bg-blue-50 text-blue-800' },
  work: { label: 'วิทยากร/ครูผู้ฝึกซ้อม', icon: '💡', color: 'bg-purple-50 text-purple-800' },
  certificate: { label: 'เกียรติบัตร/อื่นๆ', icon: '📜', color: 'bg-emerald-50 text-emerald-800' },
  school: { label: 'ผลงานโรงเรียน', icon: '🏫', color: 'bg-cyan-50 text-cyan-800' },
  administration: { label: 'ผลงานฝ่ายบริหาร', icon: '🏛️', color: 'bg-rose-50 text-rose-800' },
};

const formatDate = (date: string) => date
  ? new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${date}T00:00:00`))
  : '-';

const formatSize = (size: number) => size >= 1024 * 1024
  ? `${(size / 1024 / 1024).toFixed(1)} MB`
  : `${Math.max(1, Math.round(size / 1024))} KB`;

const escapeExcelXml = (value: unknown) => String(value ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&apos;');

const today = new Date();
const fallbackSemester: '1' | '2' = today.getMonth() >= 4 && today.getMonth() <= 9 ? '1' : '2';
const fallbackAcademicYear = String(today.getFullYear() + 543 - (today.getMonth() < 4 ? 1 : 0));

export const PortfolioModule: React.FC = () => {
  const { currentUser, portfolios, addPortfolio, updatePortfolio, markRelatedNotificationsAsRead, academicPeriod } = useApp();
  const currentSemester = academicPeriod.semester || fallbackSemester;
  const currentAcademicYear = academicPeriod.academicYear || fallbackAcademicYear;
  const currentPeriodKey = `${currentAcademicYear}-${currentSemester}`;
  const [showModal, setShowModal] = useState(false);
  const [editingPortfolio, setEditingPortfolio] = useState<StaffPortfolio | null>(null);
  const [selectedPortfolio, setSelectedPortfolio] = useState<StaffPortfolio | null>(null);
  const [filterCategory, setFilterCategory] = useState<'all' | PortfolioCategory>('all');
  const [filterDepartment, setFilterDepartment] = useState('all');
  const [filterOwner, setFilterOwner] = useState('all');
  const [filterPeriod, setFilterPeriod] = useState(() => ({
    periodKey: currentPeriodKey,
    academicYear: currentAcademicYear,
    semester: currentSemester as 'all' | '1' | '2',
  }));
  const [submitting, setSubmitting] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<PortfolioCategory>('award');
  const [formPeriod, setFormPeriod] = useState(() => ({
    periodKey: currentPeriodKey,
    academicYear: currentAcademicYear,
    semester: currentSemester,
  }));
  const [dateReceived, setDateReceived] = useState('');
  const [organizer, setOrganizer] = useState('');
  const [description, setDescription] = useState('');
  const [attachments, setAttachments] = useState<File[]>([]);
  const [removedUrls, setRemovedUrls] = useState<string[]>([]);
  const filterAcademicYear = filterPeriod.periodKey === currentPeriodKey ? filterPeriod.academicYear : currentAcademicYear;
  const filterSemester = filterPeriod.periodKey === currentPeriodKey ? filterPeriod.semester : currentSemester;
  const academicYear = formPeriod.periodKey === currentPeriodKey ? formPeriod.academicYear : currentAcademicYear;
  const semester = formPeriod.periodKey === currentPeriodKey ? formPeriod.semester : currentSemester;
  const setFilterAcademicYear = (value: string) => setFilterPeriod(previous => ({
    periodKey: currentPeriodKey,
    academicYear: value,
    semester: previous.periodKey === currentPeriodKey ? previous.semester : currentSemester,
  }));
  const setFilterSemester = (value: 'all' | '1' | '2') => setFilterPeriod(previous => ({
    periodKey: currentPeriodKey,
    academicYear: previous.periodKey === currentPeriodKey ? previous.academicYear : currentAcademicYear,
    semester: value,
  }));
  const setAcademicYear = (value: string) => setFormPeriod(previous => ({
    periodKey: currentPeriodKey,
    academicYear: value,
    semester: previous.periodKey === currentPeriodKey ? previous.semester : currentSemester,
  }));
  const setSemester = (value: '1' | '2') => setFormPeriod(previous => ({
    periodKey: currentPeriodKey,
    academicYear: previous.periodKey === currentPeriodKey ? previous.academicYear : currentAcademicYear,
    semester: value,
  }));

  React.useEffect(() => {
    if (selectedPortfolio) markRelatedNotificationsAsRead('portfolio', selectedPortfolio.id);
  }, [selectedPortfolio, markRelatedNotificationsAsRead]);

  const owners = useMemo(() => Array.from(new Map(
    portfolios.map(item => [item.userId, { id: item.userId, name: item.userName, department: item.department }]),
  ).values()).sort((a, b) => a.name.localeCompare(b.name, 'th')), [portfolios]);

  const departments = useMemo(() => Array.from(new Set(
    owners.map(owner => owner.department).filter(Boolean),
  )).sort((a, b) => a.localeCompare(b, 'th')), [owners]);

  const departmentOwners = useMemo(() => owners.filter(owner =>
    filterDepartment === 'all' || owner.department === filterDepartment
  ), [filterDepartment, owners]);

  const academicYears = useMemo(() => Array.from(new Set([
    currentAcademicYear,
    ...portfolios.map(item => item.academicYear),
  ])).sort((a, b) => Number(b) - Number(a)), [portfolios]);

  const filteredPortfolios = portfolios.filter(item =>
    (filterCategory === 'all' || item.category === filterCategory) &&
    (filterDepartment === 'all' || item.department === filterDepartment) &&
    (filterOwner === 'all' || item.userId === filterOwner) &&
    (filterAcademicYear === 'all' || item.academicYear === filterAcademicYear) &&
    (filterSemester === 'all' || item.semester === filterSemester),
  );

  const exportFilteredExcel = () => {
    if (filteredPortfolios.length === 0) {
      alert('ไม่มีข้อมูลตามตัวกรองสำหรับส่งออก');
      return;
    }

    const headers = ['ลำดับ', 'ชื่อบุคลากร', 'กลุ่มสาระ/กลุ่มงาน', 'ประเภท', 'ชื่อผลงาน', 'ภาคเรียน', 'ปีการศึกษา', 'วันที่ได้รับ', 'หน่วยงานที่มอบ/ผู้จัด', 'รายละเอียด', 'จำนวนไฟล์แนบ'];
    const rows = filteredPortfolios.map((item, index) => [
      index + 1,
      item.userName,
      item.department,
      categoryInfo[item.category].label,
      item.title,
      item.semester,
      item.academicYear,
      formatDate(item.dateReceived),
      item.organizer,
      item.description,
      item.attachments.length,
    ]);
    const excelRow = (values: unknown[], header = false) => `<Row>${values.map(value => `<Cell${header ? ' ss:StyleID="Header"' : ''}><Data ss:Type="${typeof value === 'number' ? 'Number' : 'String'}">${escapeExcelXml(value)}</Data></Cell>`).join('')}</Row>`;
    const workbook = `<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?>
      <Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
        <Styles><Style ss:ID="Header"><Font ss:Bold="1"/><Interior ss:Color="#FDE68A" ss:Pattern="Solid"/></Style></Styles>
        <Worksheet ss:Name="ทะเบียนผลงาน"><Table>${excelRow(headers, true)}${rows.map(row => excelRow(row)).join('')}</Table></Worksheet>
      </Workbook>`;
    const blob = new Blob([`\ufeff${workbook}`], { type: 'application/vnd.ms-excel;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const ownerLabel = filterOwner === 'all' ? (filterDepartment === 'all' ? 'ทุกคน' : filterDepartment) : owners.find(owner => owner.id === filterOwner)?.name || 'บุคลากร';
    link.href = url;
    link.download = `ทะเบียนผลงาน-${ownerLabel}-${filterSemester}-${filterAcademicYear}.xls`.replace(/[\\/:*?"<>|]/g, '-');
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const returnToCurrentSemester = () => {
    setFilterAcademicYear(currentAcademicYear);
    setFilterSemester(currentSemester);
  };

  const resetForm = () => {
    setEditingPortfolio(null);
    setRemovedUrls([]);
    setTitle(''); setCategory('award'); setSemester(currentSemester);
    setAcademicYear(currentAcademicYear);
    setDateReceived(''); setOrganizer(''); setDescription(''); setAttachments([]);
  };

  const handleCreatePortfolio = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim() || !academicYear.trim() || !dateReceived || !organizer.trim() || !description.trim()) {
      alert('กรุณากรอกข้อมูลให้ครบถ้วน'); return;
    }
    if (submitting) return;
    const retained = editingPortfolio?.attachments.filter(file => !removedUrls.includes(file.url)).length ?? 0;
    if (retained + attachments.length > 10 || attachments.some(file => file.size === 0 || file.size > 10 * 1024 * 1024)) {
      alert('แนบได้ไม่เกิน 10 ไฟล์ และแต่ละไฟล์ต้องไม่เกิน 10 MB'); return;
    }
    setSubmitting(true);
    const item = { title, category, semester, academicYear, dateReceived, organizer, description };
    const saved = editingPortfolio ? await updatePortfolio(editingPortfolio.id, item, attachments, removedUrls) : await addPortfolio(item, attachments);
    setSubmitting(false);
    if (saved) { setShowModal(false); resetForm(); }
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="relative overflow-hidden bg-gradient-to-br from-amber-500 via-amber-600 to-orange-700 rounded-3xl p-5 sm:p-7 text-white shadow-[0_18px_45px_-24px_rgba(180,83,9,.75)]">
        <div className="absolute -right-16 -top-20 h-56 w-56 rounded-full bg-white/10" />
        <div className="absolute right-36 -bottom-20 h-40 w-40 rounded-full bg-yellow-300/10" />
        <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-start gap-3 sm:gap-4 min-w-0">
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shadow-inner shrink-0"><Award className="w-6 h-6 text-yellow-100" /></div>
            <div className="min-w-0">
              <h2 className="text-lg sm:text-2xl font-extrabold leading-tight">ระบบทะเบียนผลงานและรางวัลบุคลากร</h2>
              <p className="text-xs sm:text-sm font-medium text-yellow-100 mt-1">Staff Portfolio &amp; ว.PA</p>
              <p className="text-amber-50/90 text-xs sm:text-sm mt-2 max-w-3xl">รวบรวมรางวัล ผลงานบุคลากร ผลงานโรงเรียน ผลงานฝ่ายบริหาร การอบรม งานวิทยากร/ครูผู้ฝึกซ้อม และเกียรติบัตร ค้นหาและตรวจสอบย้อนหลังได้ง่าย</p>
            </div>
          </div>
          <button onClick={() => { resetForm(); setShowModal(true); }} className="flex items-center justify-center gap-2 bg-white text-amber-800 px-5 py-3 rounded-2xl font-bold hover:bg-amber-50 shadow-lg shadow-amber-950/10 shrink-0 transition-transform hover:-translate-y-0.5"><Plus className="w-5 h-5 text-amber-600" /> บันทึกผลงานใหม่</button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Summary label="ผลงานทั้งหมดในระบบ" value={`${portfolios.length} รายการ`} icon="🏆" />
        <Summary label="แฟ้มบุคลากร" value={`${owners.length} คน`} icon="📁" />
        <Summary label="รายการของฉัน" value={`${portfolios.filter(item => item.userId === currentUser.id).length} รายการ`} icon="👤" />
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 space-y-4">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center"><Search className="w-4 h-4" /></div>
            <div><h3 className="font-bold text-slate-800">ค้นหาและกรองข้อมูล</h3><p className="text-xs text-slate-500">เลือกช่วงเวลา ประเภท กลุ่มงาน หรือรายชื่อบุคลากร</p></div>
          </div>
        <div className="rounded-2xl bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-100 p-3 sm:p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-amber-900">กำลังแสดงข้อมูล</p>
            <p className="text-sm font-bold text-slate-800">
              {filterAcademicYear === 'all' ? 'ทุกปีการศึกษา' : `ปีการศึกษา ${filterAcademicYear}`}
              {' · '}
              {filterSemester === 'all' ? 'ทุกภาคเรียน' : `ภาคเรียนที่ ${filterSemester}`}
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full xl:w-auto">
            <select aria-label="เลือกปีการศึกษา" value={filterAcademicYear} onChange={event => setFilterAcademicYear(event.target.value)} className="px-3 py-2 rounded-xl border border-amber-200 text-xs bg-white">
              <option value="all">ทุกปีการศึกษา</option>
              {academicYears.map(year => <option key={year} value={year}>ปีการศึกษา {year}</option>)}
            </select>
            <select aria-label="เลือกภาคเรียน" value={filterSemester} onChange={event => setFilterSemester(event.target.value as 'all' | '1' | '2')} className="px-3 py-2 rounded-xl border border-amber-200 text-xs bg-white">
              <option value="all">ทุกภาคเรียน</option>
              <option value="1">ภาคเรียนที่ 1</option>
              <option value="2">ภาคเรียนที่ 2</option>
            </select>
            <button type="button" onClick={returnToCurrentSemester} className="px-3 py-2 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700">กลับสู่ {currentSemester}/{currentAcademicYear}</button>
          </div>
        </div>
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Filter className="w-4 h-4 text-slate-400" />
            {(['all', ...Object.keys(categoryInfo)] as Array<'all' | PortfolioCategory>).map(value => <button key={value} onClick={() => setFilterCategory(value)} className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${filterCategory === value ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>{value === 'all' ? `ทั้งหมด (${portfolios.length})` : `${categoryInfo[value].icon} ${categoryInfo[value].label}`}</button>)}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2">
            <select aria-label="เลือกกลุ่มสาระหรือกลุ่มงาน" value={filterDepartment} onChange={event => { setFilterDepartment(event.target.value); setFilterOwner('all'); }} className="px-3 py-2.5 rounded-xl border border-slate-200 text-xs bg-white w-full"><option value="all">ทุกกลุ่มสาระ/กลุ่มงาน</option>{departments.map(department => <option key={department} value={department}>{department}</option>)}</select>
            <select aria-label="เลือกบุคลากรที่ต้องการตรวจสอบ" value={filterOwner} onChange={event => setFilterOwner(event.target.value)} className="px-3 py-2.5 rounded-xl border border-slate-200 text-xs bg-white w-full"><option value="all">บุคลากรทุกคนในกลุ่ม</option>{departmentOwners.map(owner => <option key={owner.id} value={owner.id}>{owner.name}</option>)}</select>
            <button onClick={exportFilteredExcel} className="sm:col-span-2 xl:col-span-1 px-4 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-emerald-100"><FileSpreadsheet className="w-4 h-4" /> ส่งออก Excel</button>
          </div>
        </div>
        </div>

        {filteredPortfolios.length === 0 ? <div className="min-h-64 py-16 px-5 text-center text-slate-500 flex flex-col items-center justify-center"><div className="w-20 h-20 rounded-3xl bg-slate-50 flex items-center justify-center mb-4"><FolderOpen className="w-11 h-11 text-slate-300" /></div><p className="font-bold text-slate-700">ยังไม่มีข้อมูลในแฟ้มนี้</p><p className="text-xs mt-1.5 max-w-sm">เลือก “บันทึกผลงานใหม่” เพื่อเพิ่มข้อมูลและเอกสารประกอบ หรือเปลี่ยนตัวกรองเพื่อดูข้อมูลช่วงอื่น</p></div> : (
          <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">{filteredPortfolios.map(item => {
            const info = categoryInfo[item.category];
            const firstImage = item.attachments.find(file => file.type === 'image');
            return <article key={item.id} className="rounded-2xl border border-slate-200 overflow-hidden shadow-xs hover:shadow-md transition-shadow bg-white">
              {item.userId === currentUser.id && <button type="button" className="m-3 px-3 py-2 rounded-xl border border-amber-300 text-amber-800 text-xs font-semibold" onClick={() => { setEditingPortfolio(item); setRemovedUrls([]); setTitle(item.title); setCategory(item.category); setFormPeriod({ periodKey: currentPeriodKey, academicYear: item.academicYear, semester: item.semester }); setDateReceived(item.dateReceived); setOrganizer(item.organizer); setDescription(item.description); setAttachments([]); setShowModal(true); }}>แก้ไขผลงาน</button>}
              {firstImage && <img src={firstImage.url} alt={item.title} className="w-full h-40 object-cover" />}
              <div className="p-4 space-y-3"><div className="flex items-center justify-between gap-2"><span className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${info.color}`}>{info.icon} {info.label}</span><span className="text-[11px] text-slate-500">ภาคเรียน {item.semester}/{item.academicYear}</span></div><h3 className="font-bold text-slate-800 leading-snug">{item.title}</h3><p className="text-xs text-slate-600 line-clamp-2">{item.description}</p><div className="border-t border-slate-100 pt-3 space-y-1.5 text-xs"><div className="flex items-start gap-2"><UserRound className="w-4 h-4 text-slate-400 shrink-0" /><span><b>{item.userName}</b><br />{item.department}</span></div><div className="flex items-center gap-2"><Calendar className="w-4 h-4 text-slate-400" /><span>{formatDate(item.dateReceived)}</span></div><div className="flex items-center gap-2"><Paperclip className="w-4 h-4 text-slate-400" /><span>{item.attachments.length} ไฟล์แนบ</span></div></div><button onClick={() => setSelectedPortfolio(item)} className="w-full py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-slate-800"><Eye className="w-4 h-4" /> เปิดดูรายละเอียดและเอกสาร</button></div>
            </article>;
          })}</div>
        )}
      </div>

      {showModal && <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4"><div className="bg-white rounded-2xl sm:rounded-3xl max-w-2xl w-full shadow-2xl max-h-[94vh] overflow-y-auto"><div className="sticky top-0 bg-white z-10 flex items-center justify-between p-5 border-b border-slate-100 rounded-t-3xl"><div><h3 className="font-bold text-slate-800">บันทึกผลงานและรางวัลบุคลากร</h3><p className="text-xs text-slate-500">จัดเก็บในแฟ้มของ {currentUser.name}</p></div><button type="button" onClick={() => setShowModal(false)} className="p-2 rounded-xl hover:bg-slate-100"><X className="w-5 h-5" /></button></div>
        <form onSubmit={handleCreatePortfolio} className="p-5 space-y-4 text-xs">
          {editingPortfolio && editingPortfolio.attachments.length > 0 && (
            <Field label="รูปภาพและเอกสารเดิม">
              {editingPortfolio.attachments.map((file, index) => {
                const removed = removedUrls.includes(file.url);
                return (
                  <div key={`${file.url}-${index}`} className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2">
                    <a href={file.url} target="_blank" rel="noreferrer" className={`min-w-0 truncate ${removed ? 'line-through text-slate-500' : 'text-slate-800'}`}>{file.name}</a>
                    <button type="button" className="shrink-0 font-semibold text-rose-700" onClick={() => setRemovedUrls(previous =>
                      removed ? previous.filter(url => url !== file.url) : [...previous, file.url]
                    )}>{removed ? 'เก็บไฟล์ไว้' : 'เอาออก'}</button>
                  </div>
                );
              })}
            </Field>
          )}
          <Field label="ชื่อผลงาน / รางวัล / หลักสูตร"><input required value={title} onChange={e => setTitle(e.target.value)} className="form-input" placeholder="ระบุชื่อรายการ" /></Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3"><Field label="ประเภทผลงาน"><select value={category} onChange={e => setCategory(e.target.value as PortfolioCategory)} className="form-input">{(Object.keys(categoryInfo) as PortfolioCategory[]).map(value => <option key={value} value={value}>{categoryInfo[value].icon} {categoryInfo[value].label}</option>)}</select></Field><Field label="ภาคเรียน"><select value={semester} onChange={e => setSemester(e.target.value as '1' | '2')} className="form-input"><option value="1">ภาคเรียนที่ 1</option><option value="2">ภาคเรียนที่ 2</option></select></Field></div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3"><Field label="ปีการศึกษา"><input required readOnly={!editingPortfolio} inputMode="numeric" pattern="[0-9]{4}" maxLength={4} value={academicYear} onChange={e => setAcademicYear(e.target.value)} className="form-input" /></Field><Field label="วัน เดือน ปี ที่ได้รับ"><input required type="date" value={dateReceived} onChange={e => setDateReceived(e.target.value)} className="form-input" /></Field></div>
          <Field label="หน่วยงานที่มอบรางวัล / ผู้จัด"><input required value={organizer} onChange={e => setOrganizer(e.target.value)} className="form-input" placeholder="ระบุชื่อหน่วยงาน" /></Field>
          <Field label="รายละเอียด"><textarea required rows={4} value={description} onChange={e => setDescription(e.target.value)} className="form-input resize-y" placeholder="อธิบายรายละเอียดและผลลัพธ์ที่ได้รับ" /></Field>
          {<Field label="แนบรูปภาพและเอกสาร (ไม่เกิน 10 ไฟล์ ไฟล์ละ 10 MB)"><label className="border-2 border-dashed border-slate-200 rounded-xl p-5 flex flex-col items-center gap-2 cursor-pointer hover:border-amber-400 hover:bg-amber-50/40"><Paperclip className="w-6 h-6 text-amber-600" /><span className="font-semibold">เลือกไฟล์รูปภาพหรือเอกสาร</span><span className="text-[11px] text-slate-500">JPG, PNG, WEBP, PDF, Word, Excel, PowerPoint</span><input type="file" multiple accept="image/jpeg,image/png,image/webp,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx" onChange={e => { const files = Array.from(e.target.files ?? []); setAttachments(previous => [...previous, ...files]); e.target.value = ''; }} className="hidden" /></label>{attachments.length > 0 && <div className="mt-2 space-y-1">{attachments.map((file, index) => <div key={`${file.name}-${index}`} className="flex items-center justify-between bg-slate-50 rounded-lg px-3 py-2"><span className="truncate pr-3">{file.name}</span><span className="text-slate-400 shrink-0">{formatSize(file.size)}</span><button type="button" className="ml-2 text-rose-700" aria-label={`เอาไฟล์ ${file.name} ออก`} onClick={() => setAttachments(previous => previous.filter((_, i) => i !== index))}>เอาออก</button></div>)}</div>}</Field>}
          <div className="pt-3 border-t border-slate-100 flex justify-end gap-2"><button type="button" onClick={() => setShowModal(false)} className="px-4 py-2.5 rounded-xl border border-slate-200">ยกเลิก</button><button disabled={submitting} type="submit" className="px-5 py-2.5 rounded-xl bg-amber-600 text-white font-semibold disabled:opacity-60">{submitting ? 'กำลังบันทึก...' : 'บันทึกผลงาน'}</button></div>
        </form></div></div>}

      {selectedPortfolio && <PortfolioDetail item={selectedPortfolio} onClose={() => setSelectedPortfolio(null)} />}
      <style jsx global>{`.form-input{width:100%;border:1px solid #e2e8f0;border-radius:.75rem;background:#f8fafc;padding:.65rem .8rem;outline:none}.form-input:focus{background:white;border-color:#f59e0b;box-shadow:0 0 0 2px rgba(245,158,11,.15)}`}</style>
    </div>
  );
};

const Summary = ({ label, value, icon }: { label: string; value: string; icon: string }) => <div className="group bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between hover:border-amber-200 hover:shadow-md transition-all"><div><div className="text-xs font-medium text-slate-500">{label}</div><div className="text-2xl font-extrabold text-slate-800 mt-1">{value}</div></div><div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-50 to-orange-100 flex items-center justify-center text-xl group-hover:scale-105 transition-transform">{icon}</div></div>;
const Field = ({ label, children }: { label: string; children: React.ReactNode }) => <div><label className="block font-semibold text-slate-700 mb-1.5">{label}</label>{children}</div>;

const PortfolioDetail = ({ item, onClose }: { item: StaffPortfolio; onClose: () => void }) => {
  const info = categoryInfo[item.category];
  return <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4"><div className="bg-white rounded-2xl max-w-3xl w-full max-h-[94vh] overflow-y-auto shadow-2xl"><div className="sticky top-0 bg-white p-5 border-b flex items-start justify-between gap-3"><div><span className={`inline-block px-2.5 py-1 rounded-lg text-xs font-semibold ${info.color}`}>{info.icon} {info.label}</span><h3 className="font-bold text-lg text-slate-800 mt-2">{item.title}</h3></div><button onClick={onClose} className="p-2 rounded-xl hover:bg-slate-100"><X className="w-5 h-5" /></button></div><div className="p-5 space-y-5"><div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm bg-slate-50 rounded-2xl p-4 [&>p]:min-w-0 [&>p]:wrap-break-word"><p><b>เจ้าของแฟ้ม:</b> {item.userName}</p><p><b>กลุ่มงาน:</b> {item.department}</p><p><b>ภาคเรียน/ปีการศึกษา:</b> {item.semester}/{item.academicYear}</p><p><b>วันที่ได้รับ:</b> {formatDate(item.dateReceived)}</p><p className="md:col-span-2"><b>หน่วยงานที่มอบ:</b> {item.organizer}</p></div><div><h4 className="font-bold text-slate-800 mb-2">รายละเอียด</h4><p className="text-sm text-slate-700 whitespace-pre-wrap">{item.description}</p></div><div><h4 className="font-bold text-slate-800 mb-3">รูปภาพและเอกสารแนบ ({item.attachments.length})</h4>{item.attachments.length === 0 ? <p className="text-sm text-slate-400">ไม่มีไฟล์แนบ</p> : <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{item.attachments.map((file, index) => <a key={`${file.url}-${index}`} href={file.url} target="_blank" rel="noreferrer" className="border rounded-xl p-3 flex items-center gap-3 hover:border-amber-400 hover:bg-amber-50"><div className="w-10 h-10 rounded-lg bg-white border flex items-center justify-center shrink-0">{file.type === 'image' ? <ImageIcon className="w-5 h-5 text-blue-600" /> : <FileText className="w-5 h-5 text-rose-600" />}</div><div className="min-w-0"><p className="text-xs font-semibold truncate">{file.name}</p><p className="text-[11px] text-slate-400">{formatSize(file.size)} · เปิดไฟล์</p></div></a>)}</div>}</div></div></div></div>;
};
