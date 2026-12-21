'use client';
import { SignaturePadModal } from '../SignaturePadModal';
import { DutyPdfPreview } from '../DutyPdfPreview';

import React, { useEffect, useState, useMemo, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { BuddhistLeaveDatePicker } from '../BuddhistLeaveDatePicker';
import { useLanguage } from '../../context/LanguageContext';
import { LeaveType, LeaveRequest } from '../../types';
import { LeavePrintDocument } from '../LeavePrintDocument';
import { leaveScheduleDates, leaveScheduleTotal, type LeaveDayPeriod } from '../../lib/leave-schedule';
import { AcademicPeriodFilterBar, useAcademicPeriodRecords } from '../AcademicPeriodFilter';
import { MonthlyRequestCalendar } from '../MonthlyRequestCalendar';
import { SickLeaveNoticeQueue } from './SickLeaveNoticeQueue';
import {
  LEAVE_APPROVAL_STAGE_DETAILS,
  LeaveApprovalActionStage,
  getLeaveApprover,
  getLeaveApproverForRequest,
  getForeignLeaveReviewer,
  isExecutiveUser,
} from '../../config/approvalWorkflow';
import {
  CalendarDays,
  Plus,
  CheckCircle2,
  XCircle,
  Clock,
  UserCheck,
  FileText,
  Filter,
  History,
  Sparkles,
  Table as TableIcon,
  Check,
  Printer,
  Trash2,
  RotateCcw,
} from 'lucide-react';

const leaveFormDefaults = {
  th: {
    writtenAt: 'โรงเรียนมกุฎเมืองราชวิทยาลัย',
    organization: 'สำนักงานเขตพื้นที่การศึกษามัธยมศึกษาชลบุรี ระยอง',
    contactAddress: '-',
  },
  en: {
    writtenAt: 'Makudmuang Rachawitthayalai School',
    organization: 'The Secondary Educational Service Area Office Chonburi Rayong',
    contactAddress: '-',
  },
} as const;

export const LeaveModule: React.FC = () => {
  const { language, t } = useLanguage();
  const leavePeriodLabels: Record<LeaveDayPeriod, string> = {
    full: t('เต็มวัน', 'Full day'),
    morning: t('ครึ่งวันเช้า', 'Morning half-day'),
    afternoon: t('ครึ่งวันบ่าย', 'Afternoon half-day'),
    none: t('ไม่ลา', 'No leave'),
  };
  const {
    currentUser,
    leaveRequests: allLeaveRequests,
    addLeaveRequest,
    editPendingRequest,
    deleteLeaveRequest,
    cancelApprovedLeave,
    returnLeaveToReviewer,
    reviewLeaveByAdmin,
    acknowledgeLeaveBySecretary,
    approveLeaveByDeputy,
    approveLeaveByDirector,
    rejectLeaveAtStage,
    users,
    pipelinesConfig,
    markRelatedNotificationsAsRead,
  } = useApp();
  const periodFilter = useAcademicPeriodRecords(allLeaveRequests);
  const leaveRequests = periodFilter.records;

  const [showModal, setShowModal] = useState(false);
  const [editingRequest, setEditingRequest] = useState<LeaveRequest | null>(null);
  const [filterType, setFilterType] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [viewStartDate, setViewStartDate] = useState('');
  const [viewEndDate, setViewEndDate] = useState('');
  const [selectedRequest, setSelectedRequest] = useState<LeaveRequest | null>(null);
  const [returningLeave, setReturningLeave] = useState(false);
  const [cancellingLeave, setCancellingLeave] = useState(false);
  const [printRequest, setPrintRequest] = useState<LeaveRequest | null>(null);
  const [approvalComment, setApprovalComment] = useState('');
  const [approverSignature, setApproverSignature] = useState<string | undefined>(currentUser.signatureUrl);
  const [showApproverSigModal, setShowApproverSigModal] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState<{ type: string; name: string; dataUrl: string } | null>(null);
  const [submittingLeave, setSubmittingLeave] = useState(false);
  const submittingLeaveRef = useRef(false);

  // Form fields according to official government form
  const [writtenAtOverride, setWrittenAt] = useState<string | null>(null);
  const [userPosition, setUserPosition] = useState(currentUser.position);
  const [organizationOverride, setOrganization] = useState<string | null>(null);
  const [leaveType, setLeaveType] = useState<LeaveType>('personal');
  const [otherLeaveDetails, setOtherLeaveDetails] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [leavePeriods, setLeavePeriods] = useState<Record<string, LeaveDayPeriod>>({});
  const leaveSchedule = useMemo(() => leaveScheduleDates(startDate, endDate).map(day => ({ ...day, period: day.period === 'none' ? 'none' as const : leavePeriods[day.date] ?? day.period })), [startDate, endDate, leavePeriods]);
  const totalDays = leaveScheduleTotal(leaveSchedule);
  const [reason, setReason] = useState('');
  const [contactAddressOverride, setContactAddress] = useState<string | null>(null);
  const [contactPhone, setContactPhone] = useState(currentUser.phone);
  const [signatureUrl, setSignatureUrl] = useState<string | undefined>(currentUser.signatureUrl);
  const [showSigModal, setShowSigModal] = useState(false);
  const [leaveAttachments, setLeaveAttachments] = useState<Array<{ type: string; name: string; dataUrl: string }>>([]);
  const localizedDefaults = leaveFormDefaults[language];
  const writtenAt = writtenAtOverride ?? localizedDefaults.writtenAt;
  const organization = organizationOverride ?? localizedDefaults.organization;
  const contactAddress = contactAddressOverride ?? localizedDefaults.contactAddress;

  useEffect(() => {
    const openedRequest = selectedRequest || printRequest;
    if (openedRequest) markRelatedNotificationsAsRead('leave', openedRequest.id);
  }, [selectedRequest, printRequest, markRelatedNotificationsAsRead]);

  const addLeaveAttachments = (event: React.ChangeEvent<HTMLInputElement>, type: string) => {
    const files = Array.from(event.target.files || []);
    files.forEach(file => {
      const reader = new FileReader();
      reader.onload = () => setLeaveAttachments(prev => [...prev, { type, name: file.name, dataUrl: String(reader.result || '') }]);
      reader.readAsDataURL(file);
    });
    event.target.value = '';
  };

  // Auto-fetch last leave record of currentUser from system history
  const lastLeaveRecord = useMemo(() => {
    const userLeaves = leaveRequests.filter(r => r.userId === currentUser.id && r.status === 'approved');
    if (userLeaves.length === 0) return null;
    return userLeaves.sort((a, b) => new Date(b.endDate).getTime() - new Date(a.endDate).getTime())[0];
  }, [leaveRequests, currentUser.id]);

  const resetLeaveForm = () => {
    setEditingRequest(null);
    setWrittenAt(null);
    setUserPosition(currentUser.position);
    setOrganization(null);
    setLeaveType('personal');
    setOtherLeaveDetails('');
    setStartDate('');
    setEndDate('');
    setLeavePeriods({});
    setReason('');
    setContactAddress(null);
    setContactPhone(currentUser.phone);
    setSignatureUrl(currentUser.signatureUrl);
    setLeaveAttachments([]);
  };

  const openNewLeaveForm = () => {
    resetLeaveForm();
    setShowModal(true);
  };

  const openEditLeaveForm = (request: LeaveRequest) => {
    setEditingRequest(request);
    setWrittenAt(request.writtenAt || localizedDefaults.writtenAt);
    setUserPosition(request.userPosition || currentUser.position);
    setOrganization(request.organization || localizedDefaults.organization);
    setLeaveType(request.leaveType);
    setOtherLeaveDetails(request.otherLeaveDetails || '');
    setStartDate(request.startDate);
    setEndDate(request.endDate);
    setLeavePeriods(Object.fromEntries((request.leaveSchedule || []).map(day => [day.date, day.period])));
    setReason(request.reason);
    setContactAddress(request.contactAddress || localizedDefaults.contactAddress);
    setContactPhone(request.contactPhone || currentUser.phone);
    setSignatureUrl(request.signatureUrl || currentUser.signatureUrl);
    setLeaveAttachments(request.attachments || []);
    setShowModal(true);
  };

  const closeLeaveForm = () => {
    setShowModal(false);
    setEditingRequest(null);
  };

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingLeaveRef.current) return;
    if (!startDate || !endDate || !reason) {
      alert(t('กรุณากรอกข้อมูลวันที่และเหตุผลการลาให้ครบถ้วน'));
      return;
    }
    if (!leaveSchedule.length || totalDays < 0.5) {
      alert(t('กรุณาเลือกช่วงวันที่ไม่เกิน 366 วันและเลือกวันลาอย่างน้อยครึ่งวัน'));
      return;
    }

    if (leaveType === 'other' && !otherLeaveDetails.trim()) {
      alert(t('กรุณาระบุประเภทการลาเพิ่มเติม'));
      return;
    }

    if (!signatureUrl) {
      alert(t('กรุณาเซ็นชื่อหรืออัปโหลดรูปลายเซ็นก่อนส่งใบลา'));
      setShowSigModal(true);
      return;
    }

    const pastCount = leaveType === 'sick' ? currentUser.leaveCount?.sick || 0 : currentUser.leaveCount?.personal || 0;
    const pastDays = leaveType === 'sick' ? currentUser.leaveUsed.sick : currentUser.leaveUsed.personal;
    const currentDays = totalDays;

    const leaveData = {
      userId: currentUser.id,
      userName: currentUser.name,
      userPosition,
      department: currentUser.department,
      organization,
      writtenAt,
      leaveType,
      otherLeaveDetails: leaveType === 'other' ? otherLeaveDetails.trim() : undefined,
      startDate,
      endDate,
      totalDays: currentDays,
      leaveSchedule,
      reason,
      contactAddress,
      contactPhone,
      lastLeave: lastLeaveRecord ? {
        hasHistory: true,
        type: lastLeaveRecord.leaveType,
        startDate: lastLeaveRecord.startDate,
        endDate: lastLeaveRecord.endDate,
        days: lastLeaveRecord.totalDays
      } : undefined,
      leaveStats: {
        pastCount,
        pastDays,
        currentDays,
        totalDays: pastDays + currentDays
      },
      signatureUrl,
      attachments: leaveAttachments,
    };

    submittingLeaveRef.current = true;
    setSubmittingLeave(true);
    let submitted = false;
    try {
      submitted = editingRequest
        ? await editPendingRequest('leave', editingRequest.id, editingRequest.requestVersion ?? 1, leaveData, crypto.randomUUID())
        : await addLeaveRequest(leaveData);
    } finally {
      submittingLeaveRef.current = false;
      setSubmittingLeave(false);
    }

    if (!submitted) return;
    closeLeaveForm();
    resetLeaveForm();
  };

  const isExecutive = isExecutiveUser(currentUser);
  const leaveApproverIds = [
    getLeaveApprover(pipelinesConfig, 'secretary_ack'),
    getLeaveApprover(pipelinesConfig, 'admin_review'),
    getForeignLeaveReviewer(pipelinesConfig),
    getLeaveApprover(pipelinesConfig, 'deputy_approval'),
    getLeaveApprover(pipelinesConfig, 'director_approval'),
  ];
  const canReviewLeave = isExecutive || leaveApproverIds.includes(currentUser.id);
  const hasInvalidViewDateRange = Boolean(viewStartDate && viewEndDate && viewStartDate > viewEndDate);
  const isWithinViewDateRange = (request: LeaveRequest) => !hasInvalidViewDateRange
    && (!viewEndDate || request.startDate <= viewEndDate)
    && (!viewStartDate || request.endDate >= viewStartDate);
  const dateFilteredLeaveRequests = leaveRequests.filter(isWithinViewDateRange);
  const ownRequests = dateFilteredLeaveRequests.filter(req => req.userId === currentUser.id);
  const requestsWaitingForMe = dateFilteredLeaveRequests.filter(req =>
    req.status === 'pending' && getLeaveApproverForRequest(pipelinesConfig, req.currentStage, req) === currentUser.id
  );
  const canViewAllLeaveRecords = canReviewLeave;
  const visibleLeaveRequests = canViewAllLeaveRecords ? dateFilteredLeaveRequests : ownRequests;
  const canModifyLeaveRequest = (request: LeaveRequest) => request.userId === currentUser.id
    && request.status === 'pending'
    && request.currentStage === 'secretary_ack'
    && request.canEditRequest === true
    && !request.adminReview
    && !request.deputyApproval
    && !request.directorApproval;
  const pendingRequests = isExecutive
    ? dateFilteredLeaveRequests.filter(req => req.status === 'pending')
    : canReviewLeave
      ? requestsWaitingForMe
      : ownRequests.filter(req => req.status === 'pending');
  const filteredRequests = filterType === 'pending'
    ? pendingRequests
    : filterType === 'approved'
      ? visibleLeaveRequests.filter(req => req.status === 'approved')
      : filterType === 'my'
        ? ownRequests
        : visibleLeaveRequests;

  const getLeaveTypeLabel = (type: LeaveType, otherText?: string) => {
    switch (type) {
      case 'personal': return { label: 'ลากิจส่วนตัว', bg: 'bg-blue-100 text-blue-800' };
      case 'sick': return { label: 'ลาป่วย', bg: 'bg-emerald-100 text-emerald-800' };
      case 'maternity': return { label: 'ลาคลอดบุตร', bg: 'bg-pink-100 text-pink-800' };
      case 'other': return { label: otherText ? `อื่นๆ: ${otherText}` : 'อื่นๆ (ระบุ)', bg: 'bg-purple-100 text-purple-800' };
      default: return { label: 'ลาอื่นๆ', bg: 'bg-slate-100 text-slate-800' };
    }
  };

  const getStatusBadge = (status: LeaveRequest['status']) => {
    switch (status) {
      case 'cancelled':
        return <span className="inline-flex rounded-full bg-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700">ยกเลิกแล้ว</span>;
      case 'approved':
        return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800"><CheckCircle2 className="w-3.5 h-3.5" /> อนุมัติแล้ว</span>;
      case 'rejected':
        return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-100 text-rose-800"><XCircle className="w-3.5 h-3.5" /> ไม่อนุมัติ</span>;
      default:
        return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800"><Clock className="w-3.5 h-3.5" /> อยู่ระหว่างเสนอ</span>;
    }
  };

  const activeApprovalStage: LeaveApprovalActionStage | null = selectedRequest?.status === 'pending' &&
    selectedRequest.currentStage in LEAVE_APPROVAL_STAGE_DETAILS &&
    getLeaveApproverForRequest(pipelinesConfig, selectedRequest.currentStage, selectedRequest) === currentUser.id
      ? selectedRequest.currentStage as LeaveApprovalActionStage
      : null;
  const activeApprovalDetails = activeApprovalStage
    ? LEAVE_APPROVAL_STAGE_DETAILS[activeApprovalStage]
    : null;
  const configuredLeaveReviewerId = selectedRequest
    ? getLeaveApproverForRequest(pipelinesConfig, 'admin_review', selectedRequest)
    : '';
  const leaveReviewerName = selectedRequest?.adminReview?.approvedBy
    || selectedRequest?.configuredReviewer?.name
    || users.find(user => user.id === configuredLeaveReviewerId)?.name;

  const handleDeleteDuplicate = async (request: LeaveRequest) => {
    const confirmed = window.confirm(`ยืนยันลบใบลา ${request.id} ที่ส่งซ้ำหรือไม่?\nรายการนี้จะไม่ถูกนำไปรวมในสถิติการลา`);
    if (!confirmed) return false;
    const deleted = await deleteLeaveRequest(request.id);
    if (deleted && selectedRequest?.id === request.id) setSelectedRequest(null);
    return deleted;
  };

  return (
    <div className="space-y-6">
      <AcademicPeriodFilterBar {...periodFilter} />
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-emerald-600 to-teal-700 rounded-3xl p-6 text-white shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <CalendarDays className="w-6 h-6 text-emerald-200" />
            <h2 className="text-xl font-bold">ระบบลาออนไลน์ (แบบใบลาป่วย ลากิจส่วนตัว ลาคลอดบุตร)</h2>
          </div>
          <p className="text-emerald-100 text-xs sm:text-sm">
            โรงเรียนมกุฎเมืองราชวิทยาลัย สังกัดสำนักงานเขตพื้นที่การศึกษามัธยมศึกษาชลบุรี ระยอง
          </p>
        </div>
        <button
          onClick={openNewLeaveForm}
          className="flex items-center justify-center gap-2 bg-white text-emerald-800 px-5 py-2.5 rounded-xl font-semibold hover:bg-emerald-50 transition-all shadow-sm active:scale-95 shrink-0"
        >
          <Plus className="w-5 h-5 text-emerald-600" />
          ยื่นแบบใบลาออนไลน์
        </button>
      </div>

      {/* Filter Tabs & Table */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-slate-400" />
            <span className="text-xs font-semibold text-slate-600 uppercase">ตัวกรองรายการ</span>
            <div className="flex gap-1 bg-slate-100 p-1 rounded-xl">
              <button
                onClick={() => setFilterType('all')}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${filterType === 'all' ? 'bg-white shadow-xs text-slate-800' : 'text-slate-500 hover:text-slate-800'}`}
              >
                {canViewAllLeaveRecords ? 'ทั้งหมดในระบบ' : 'รายการของฉัน'} ({visibleLeaveRequests.length})
              </button>
              {isExecutive && (
                <button
                  onClick={() => setFilterType('my')}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${filterType === 'my' ? 'bg-white shadow-xs text-slate-800' : 'text-slate-500 hover:text-slate-800'}`}
                >
                  คำขอของฉัน
                </button>
              )}
              {canReviewLeave && (
                <button
                  onClick={() => setFilterType('pending')}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${filterType === 'pending' ? 'bg-white shadow-xs text-slate-800' : 'text-slate-500 hover:text-slate-800'}`}
                >
                  {isExecutive ? 'รายการรอดำเนินการ' : 'รอฉันพิจารณา'} ({pendingRequests.length})
                </button>
              )}
              <button
                onClick={() => setFilterType('approved')}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${filterType === 'approved' ? 'bg-white shadow-xs text-slate-800' : 'text-slate-500 hover:text-slate-800'}`}
              >
                อนุมัติแล้ว
              </button>
            </div>
          </div>
          <SickLeaveNoticeQueue
            key={currentUser.id}
            isSecretary={currentUser.id === getLeaveApprover(pipelinesConfig, 'secretary_ack')}
            currentUserId={currentUser.id}
            users={users}
            leaveRequests={allLeaveRequests}
            onWriteLeave={date => {
              openNewLeaveForm();
              setLeaveType('sick');
              setStartDate(date);
              setEndDate(date);
            }}
          />
          <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-xs font-bold">
            <button type="button" onClick={() => setViewMode('list')} className={`flex items-center justify-center gap-1 rounded-lg px-3 py-1.5 ${viewMode === 'list' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'}`}><TableIcon className="h-3.5 w-3.5" />รายการ</button>
            <button type="button" onClick={() => setViewMode('calendar')} className={`flex items-center justify-center gap-1 rounded-lg px-3 py-1.5 ${viewMode === 'calendar' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-500'}`}><CalendarDays className="h-3.5 w-3.5" />ปฏิทิน</button>
          </div>
        </div>

        <div className="border-b border-slate-200 bg-slate-50/70 px-4 py-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-xs font-semibold text-slate-600">
              ตั้งแต่วันที่
              <input type="date" value={viewStartDate} onChange={event => setViewStartDate(event.target.value)} className="mt-1 block min-h-10 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-hidden focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              ถึงวันที่
              <input type="date" value={viewEndDate} onChange={event => setViewEndDate(event.target.value)} className="mt-1 block min-h-10 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-hidden focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" />
            </label>
            {(viewStartDate || viewEndDate) && (
              <button type="button" onClick={() => { setViewStartDate(''); setViewEndDate(''); }} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100">
                <RotateCcw className="h-4 w-4" /> ล้างช่วงวันที่
              </button>
            )}
            <span className="pb-2 text-xs text-slate-500">{t(`พบ ${filteredRequests.length} รายการ`, `${filteredRequests.length} ${filteredRequests.length === 1 ? 'request' : 'requests'} found`)}</span>
          </div>
          {hasInvalidViewDateRange && <p className="mt-2 text-xs font-semibold text-rose-600">วันที่เริ่มต้นต้องไม่อยู่หลังวันที่สิ้นสุด</p>}
        </div>

        {viewMode === 'calendar' && (
          <div className="p-2 sm:p-4">
            <MonthlyRequestCalendar entries={filteredRequests.filter(request => request.status !== 'cancelled').map(request => ({
              id: request.id,
              startDate: request.startDate,
              endDate: request.endDate,
              label: `${request.userName} · ${getLeaveTypeLabel(request.leaveType, request.otherLeaveDetails).label}`,
              subtitle: request.reason,
              colorClass: request.status === 'approved' ? 'bg-emerald-600' : request.status === 'rejected' ? 'bg-rose-600' : 'bg-amber-600',
              onClick: () => setSelectedRequest(request),
            }))} accentClass="bg-emerald-600" />
          </div>
        )}

        {/* Requests Table */}
        <div className={viewMode === 'list' ? '' : 'hidden'}>
          <div className="space-y-3 p-3 md:hidden">
            {filteredRequests.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-400">ไม่พบรายการใบลาตามเงื่อนไขที่เลือก</div>
            ) : filteredRequests.map(req => {
              const typeInfo = getLeaveTypeLabel(req.leaveType, req.otherLeaveDetails);
              const cumulative = req.leaveType === 'other' ? undefined : req.leaveSummary?.[req.leaveType];
              const cumulativeCount = cumulative?.totalCount ?? (req.leaveStats ? req.leaveStats.pastCount + 1 : undefined);
              const cumulativeDays = cumulative?.totalDays ?? req.leaveStats?.totalDays;
              return (
                <article key={req.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
                  <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                    <div className="min-w-0">
                      <p className="break-all font-mono text-xs font-extrabold text-emerald-700">{req.id}</p>
                      <p className="mt-1 text-sm font-extrabold text-slate-900">{req.userName}</p>
                      <p className="text-[11px] text-slate-500">{req.department}</p>
                    </div>
                    <div className="max-w-[48%] shrink-0 text-right">{getStatusBadge(req.status)}</div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 py-3 text-xs">
                    <div className="col-span-2">
                      <p className="text-[10px] font-bold text-slate-400">ประเภทและเหตุผลการลา</p>
                      <span className={`mt-1 inline-block rounded-lg px-2.5 py-1 text-[11px] font-semibold ${typeInfo.bg}`}>{typeInfo.label}</span>
                      <p className="mt-2 break-words font-semibold text-slate-700">{req.reason}</p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-2.5">
                      <p className="text-[10px] font-bold text-slate-400">ช่วงเวลาลา</p>
                      <p className="mt-1 font-semibold text-slate-700">{req.startDate}</p>
                      <p className="text-[11px] text-slate-500">ถึง {req.endDate}</p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-2.5">
                      <p className="text-[10px] font-bold text-slate-400">จำนวนและสถิติสะสม</p>
                      <p className="mt-1 font-extrabold text-slate-800">{req.totalDays} วัน</p>
                      <p className="text-[11px] text-slate-500">{cumulativeDays !== undefined ? `รวม ${cumulativeCount ?? 1} ครั้ง / ${cumulativeDays} วัน` : '-'}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
                    {canModifyLeaveRequest(req) && <>
                      <button type="button" onClick={() => openEditLeaveForm(req)} className="rounded-xl border border-blue-200 px-3 py-2 text-xs font-bold text-blue-700">แก้ไข</button>
                      <button type="button" onClick={() => void handleDeleteDuplicate(req)} className="inline-flex items-center gap-1 rounded-xl border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700"><Trash2 className="h-3.5 w-3.5" />ลบ</button>
                    </>}
                    <button type="button" onClick={() => setPrintRequest(req)} className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-emerald-700"><Printer className="h-3.5 w-3.5" />พิมพ์</button>
                    <button type="button" onClick={() => setSelectedRequest(req)} className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-indigo-700"><FileText className="h-3.5 w-3.5" />รายละเอียด</button>
                  </div>
                </article>
              );
            })}
          </div>
          <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-slate-700 font-semibold border-b border-slate-200">
              <tr>
                <th className="py-3.5 px-4">รหัสคำขอ</th>
                <th className="py-3.5 px-4">ผู้ยื่นคำขอ</th>
                <th className="py-3.5 px-4">ประเภทการลา</th>
                <th className="py-3.5 px-4">ช่วงเวลาลา</th>
                <th className="py-3.5 px-4">จำนวน</th>
                <th className="py-3.5 px-4">สถิติสะสม</th>
                <th className="py-3.5 px-4">สถานะ</th>
                <th className="py-3.5 px-4 text-right">การจัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRequests.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    ไม่พบรายการใบลาตามเงื่อนไขที่เลือก
                  </td>
                </tr>
              ) : (
                filteredRequests.map(req => {
                  const typeInfo = getLeaveTypeLabel(req.leaveType, req.otherLeaveDetails);
                  const cumulative = req.leaveType === 'other' ? undefined : req.leaveSummary?.[req.leaveType];
                  const cumulativeCount = cumulative?.totalCount ?? (req.leaveStats ? req.leaveStats.pastCount + 1 : undefined);
                  const cumulativeDays = cumulative?.totalDays ?? req.leaveStats?.totalDays;
                  return (
                    <tr key={req.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-semibold text-emerald-700">{req.id}</td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-800">{req.userName}</div>
                        <div className="text-[11px] text-slate-400">{req.department}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${typeInfo.bg}`}>
                          {typeInfo.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div>{req.startDate} ถึง {req.endDate}</div>
                        <div className="text-[11px] text-slate-400 truncate max-w-[200px]">{req.reason}</div>
                      </td>
                      <td className="py-3.5 px-4 font-bold text-slate-700">{req.totalDays} วัน</td>
                      <td className="py-3.5 px-4">
                        {cumulativeDays !== undefined ? (
                          <span className="text-[11px] text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                            รวม {cumulativeCount ?? 1} ครั้ง / {cumulativeDays} วัน
                          </span>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">{getStatusBadge(req.status)}</td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                        {canModifyLeaveRequest(req) && <>
                          <button type="button" onClick={() => openEditLeaveForm(req)} className="inline-flex items-center rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50">
                            แก้ไขข้อมูล
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteDuplicate(req)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1.5 font-semibold text-rose-700 transition-colors hover:bg-rose-100"
                            title="ลบใบลาที่ส่งซ้ำก่อนผู้ตรวจสอบใบลาลงนาม"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>ลบใบลา</span>
                          </button>
                        </>}
                        <button
                          onClick={() => setPrintRequest(req)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 text-slate-700 font-medium transition-colors inline-flex items-center gap-1"
                          title="พิมพ์รายงาน PDF"
                        >
                          <Printer className="w-3.5 h-3.5 text-emerald-600" />
                          <span>พิมพ์ PDF</span>
                        </button>
                        <button
                          onClick={() => setSelectedRequest(req)}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-indigo-50 hover:text-indigo-600 hover:border-indigo-200 text-slate-700 font-medium transition-colors inline-flex items-center gap-1"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          พิจารณา
                        </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          </div>
        </div>
      </div>

      {/* Print PDF Document View */}
      {printRequest && (
        <LeavePrintDocument
          request={printRequest}
          onClose={() => setPrintRequest(null)}
          configuredReviewerName={users.find(user => user.id === getLeaveApproverForRequest(pipelinesConfig, 'admin_review', printRequest))?.name}
          configuredReviewerPosition={users.find(user => user.id === getLeaveApproverForRequest(pipelinesConfig, 'admin_review', printRequest))?.position}
        />
      )}

      {/* Modal: New Leave Request (แบบใบลาป่วย ลากิจส่วนตัว ลาคลอดบุตร) */}
      {showModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-3xl w-full p-6 sm:p-7 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold text-lg">
                  📄
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-800">
                    {editingRequest ? 'แก้ไขแบบใบลาออนไลน์' : 'แบบใบลาป่วย ลากิจส่วนตัว ลาคลอดบุตร'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {editingRequest ? `เลขที่ ${editingRequest.id} · แก้ไขได้จนกว่าผู้ตรวจสอบใบลาจะลงนาม` : 'ระบบดึงข้อมูลประวัติการลาและข้อมูลผู้ขอให้อัตโนมัติ'}
                  </p>
                </div>
              </div>
              <button
                onClick={closeLeaveForm}
                className="text-slate-400 hover:text-slate-600 p-2 rounded-xl hover:bg-slate-100"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitLeave} className="space-y-5 mt-5 text-xs text-slate-700">
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">เขียนที่</label>
                    <input
                      type="text"
                      value={writtenAt}
                      onChange={(e) => setWrittenAt(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-medium outline-hidden"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">เรียน</label>
                    <input
                      type="text"
                      disabled
                      value={t('ผู้อำนวยการโรงเรียนมกุฎเมืองราชวิทยาลัย')}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-100 font-medium text-slate-600 outline-hidden"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">ข้าพเจ้า (ผู้ขอ)</label>
                    <input
                      type="text"
                      disabled
                      value={currentUser.name}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-100 font-bold text-slate-800 outline-hidden"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">ตำแหน่ง (ตำแหน่งครู/วิทยฐานะ)</label>
                    <input
                      type="text"
                      value={userPosition}
                      onChange={(e) => setUserPosition(e.target.value)}
                      placeholder="เช่น ครู, ครูอัตราจ้าง, ครูชำนาญการ, ครูชำนาญการพิเศษ"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-medium text-slate-700 outline-hidden focus:ring-2 focus:ring-emerald-400"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">สังกัด</label>
                    <input
                      type="text"
                      value={organization}
                      onChange={(e) => setOrganization(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 outline-hidden"
                    />
                  </div>
                </div>
              </div>

              {/* Leave Type */}
              <div>
                <label className="block font-bold text-slate-800 mb-2">ขอลา (เลือกประเภทการลา):</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-2">
                  {[
                    { id: 'sick', label: 'ลาป่วย', desc: 'ป่วยเนื่องจาก...', icon: '🏥' },
                    { id: 'personal', label: 'ลากิจส่วนตัว', desc: 'กิจส่วนตัวเนื่องจาก...', icon: '📋' },
                    { id: 'maternity', label: 'ลาคลอดบุตร', desc: 'คลอดบุตร', icon: '👶' },
                    { id: 'other', label: 'อื่นๆ (ระบุ)', desc: 'ระบุเพิ่มเติม...', icon: '✏️' },
                  ].map(opt => (
                    <button
                      type="button"
                      key={opt.id}
                      onClick={() => setLeaveType(opt.id as LeaveType)}
                      className={`p-3 rounded-2xl border text-left font-semibold transition-all flex flex-col justify-between gap-1.5 ${
                        leaveType === opt.id
                          ? 'bg-emerald-600 border-emerald-600 text-white shadow-md shadow-emerald-200'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-xl">{opt.icon}</div>
                      <div>
                        <div className="text-xs font-bold">{opt.label}</div>
                        <div className={`text-[10px] ${leaveType === opt.id ? 'text-emerald-100' : 'text-slate-400'}`}>{opt.desc}</div>
                      </div>
                    </button>
                  ))}
                </div>

                {leaveType === 'other' && (
                  <div className="p-3 bg-purple-50 rounded-xl border border-purple-200 mt-2 space-y-1">
                    <label className="block font-bold text-purple-900 text-xs">
                      โปรดระบุประเภทการลาอื่น ๆ (เช่น ลาอุปสมบท, ลาช่วยภริยาคลอดบุตร)
                    </label>
                    <input
                      type="text"
                      required
                      value={otherLeaveDetails}
                      onChange={(e) => setOtherLeaveDetails(e.target.value)}
                      placeholder="ระบุประเภทการลา..."
                      className="w-full px-3 py-2 rounded-lg border border-purple-300 bg-white text-xs outline-hidden"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  เนื่องจาก (เหตุผลการลา) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={
                    leaveType === 'sick'
                      ? t('เช่น มีอาการไข้หวัด ปวดศีรษะ และแพทย์ให้พักรักษาตัว', 'Example: I have a cold and a headache, and my doctor advised me to rest.')
                      : leaveType === 'personal'
                      ? t('เช่น ไปติดต่อราชการเรื่องโอนกรรมสิทธิ์ที่ดิน ณ สำนักงานที่ดิน', 'Example: I have an appointment at the land office to transfer property ownership.')
                      : t('ระบุเหตุผลการลา...', 'Enter your reason for leave…')
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white outline-hidden font-medium"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-2xl bg-emerald-50/50 border border-emerald-100">
                {[
                  { label: t('ตั้งแต่วันที่', 'From date'), value: startDate, onChange: setStartDate },
                  { label: t('ถึงวันที่', 'To date'), value: endDate, onChange: setEndDate },
                ].map(({ label, value, onChange }) => language === 'th' ? (
                  <BuddhistLeaveDatePicker key={label} label={label} value={value} onChange={onChange} />
                ) : (
                  <label key={label} className="block font-semibold text-emerald-900">
                    {label}
                    <input
                      type="date"
                      required
                      value={value}
                      onChange={event => onChange(event.target.value)}
                      className="mt-1 block w-full rounded-xl border border-emerald-200 bg-white px-3 py-2 outline-hidden"
                    />
                  </label>
                ))}
                <div>
                  <label className="block font-semibold text-emerald-900 mb-1">มีกำหนด (วัน)</label>
                  <div className="w-full px-3 py-2 rounded-xl border border-emerald-200 bg-white font-bold text-emerald-800">{totalDays} วัน</div>
                </div>
              </div>
              {leaveSchedule.length > 0 && <div className="space-y-2 rounded-2xl border border-emerald-100 p-4"><p className="font-bold">{t('เลือกช่วงเวลาที่ลาแต่ละวัน', 'Select leave hours for each day')}</p><p className="text-xs text-slate-500">{t('วันเสาร์–อาทิตย์ไม่นับวันลา วันหยุดอื่นให้เลือก “ไม่ลา”', 'Weekends are excluded. Select “No leave” for other holidays.')}</p>{editingRequest && !editingRequest.leaveSchedule && <p className="text-xs text-amber-700">ใบลาเดิมไม่มีข้อมูลช่วงเวลา กรุณาตรวจและเลือกวันลาอีกครั้งก่อนบันทึก</p>}<div className="max-h-64 overflow-y-auto space-y-2">{leaveSchedule.map(day => <div key={day.date} className="flex flex-wrap items-center justify-between gap-2"><span>{day.date}</span>{day.period === 'none' && [0, 6].includes(new Date(`${day.date}T00:00:00Z`).getUTCDay()) ? <span className="text-xs text-slate-500">{t('เสาร์–อาทิตย์', 'Weekend')}</span> : <select aria-label={t(`ช่วงเวลาลา ${day.date}`, `Leave hours for ${day.date}`)} value={day.period} onChange={event => setLeavePeriods(previous => ({ ...previous, [day.date]: event.target.value as LeaveDayPeriod }))} className="rounded-xl border border-slate-200 bg-white px-3 py-2"><option value="full">{leavePeriodLabels.full}</option><option value="morning">{leavePeriodLabels.morning}</option><option value="afternoon">{leavePeriodLabels.afternoon}</option><option value="none">{leavePeriodLabels.none}</option></select>}</div>)}</div></div>}

              {/* Auto-fetched Last Leave */}
              <div className="p-4 rounded-2xl bg-blue-50/60 border border-blue-200 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-blue-950 flex items-center gap-1.5">
                    <History className="w-4 h-4 text-blue-600" />
                    ประวัติการลาครั้งสุดท้าย (ดึงข้อมูลอัตโนมัติจากฐานข้อมูล)
                  </label>
                  <span className="text-[11px] font-semibold text-blue-700 bg-blue-100/80 px-2 py-0.5 rounded-full flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-amber-500" /> ระบบดึงให้อัตโนมัติ
                  </span>
                </div>

                {lastLeaveRecord ? (
                  <div className="p-3 bg-white rounded-xl border border-blue-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div className="space-y-0.5">
                      <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ข้าพเจ้าเคยลา: <span className="text-blue-700 font-bold">{getLeaveTypeLabel(lastLeaveRecord.leaveType).label}</span>
                      </div>
                      <div className="text-slate-500 text-[11px]">
                        ครั้งสุดท้ายตั้งแต่วันที่ <strong>{lastLeaveRecord.startDate}</strong> ถึง <strong>{lastLeaveRecord.endDate}</strong> (มีกำหนด <strong>{lastLeaveRecord.totalDays} วัน</strong>)
                      </div>
                    </div>
                    <span className="text-[10px] bg-slate-100 text-slate-600 px-2 py-1 rounded-md font-mono shrink-0">
                      เลขที่ {lastLeaveRecord.id}
                    </span>
                  </div>
                ) : (
                  <div className="p-3 bg-white rounded-xl border border-slate-200 text-slate-500 text-xs italic">
                    ✓ ยังไม่มีประวัติการลาที่ได้รับอนุมัติในรอบปีงบประมาณนี้ (ยื่นขอลาเป็นครั้งแรก)
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    ที่อยู่/สถานที่ที่สามารถติดต่อได้ระหว่างลา
                  </label>
                  <input
                    type="text"
                    value={contactAddress}
                    onChange={(e) => setContactAddress(e.target.value)}
                    placeholder="-"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-hidden"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    เบอร์โทรศัพท์ติดต่อ
                  </label>
                  <input
                    type="tel"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-hidden"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-blue-50 border border-blue-200 space-y-3">
                <div className="font-bold text-blue-900">📎 เอกสารแนบประกอบใบลา (เพิ่มได้หลายรายการ)</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[['medical', t('ใบรับรองแพทย์')], ['period_exchange', t('ใบแลกคาบ')], ['other', t('เอกสารอื่น ๆ')]].map(([type, label]) => (
                    <label key={type} className="cursor-pointer text-center px-3 py-2 rounded-xl bg-white border border-blue-200 text-blue-800 font-semibold text-xs hover:bg-blue-100">
                      + {t('แนบ', 'Attach')} {label}
                      <input type="file" multiple accept="image/*,.pdf,.doc,.docx" className="hidden" onChange={(e) => addLeaveAttachments(e, type)} />
                    </label>
                  ))}
                </div>
                {leaveAttachments.length > 0 && <div className="space-y-1">{leaveAttachments.map((file, index) => <div key={`${file.name}-${index}`} className="flex items-center justify-between bg-white rounded-lg px-3 py-1.5 text-xs"><span>📄 {file.type === 'medical' ? 'ใบรับรองแพทย์' : file.type === 'period_exchange' ? 'ใบแลกคาบ' : 'เอกสารอื่น ๆ'}: {file.name}</span><button type="button" className="text-red-600" onClick={() => setLeaveAttachments(prev => prev.filter((_, i) => i !== index))}>ลบ</button></div>)}</div>}
              </div>

              {/* Signature Section */}
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-700 text-xs flex items-center gap-1.5">
                    <span>✍️ ลายมือชื่อผู้ขอลา (เซ็นสด หรือ อัปโหลดรูปภาพ)</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowSigModal(true)}
                    className="px-3 py-1 bg-white border border-emerald-300 hover:bg-emerald-50 text-emerald-800 rounded-xl text-xs font-bold transition-all shadow-2xs"
                  >
                    {signatureUrl ? '✏️ เปลี่ยนลายเซ็น' : '+ เซ็นชื่อ / อัปโหลดรูปลายเซ็น'}
                  </button>
                </div>

                {signatureUrl ? (
                  <div className="h-20 bg-white rounded-xl border border-emerald-200 p-2 flex items-center justify-center relative">
                    <img src={signatureUrl} alt="Signature" className="max-h-full object-contain" />
                    <span className="absolute bottom-1 right-2 text-[10px] text-emerald-700 font-bold bg-emerald-50 px-1.5 py-0.5 rounded">
                      ✓ มีลายเซ็นแล้ว
                    </span>
                  </div>
                ) : (
                  <div
                    onClick={() => setShowSigModal(true)}
                    className="h-16 border-2 border-dashed border-slate-300 rounded-xl flex items-center justify-center text-slate-400 text-xs cursor-pointer hover:border-emerald-400 hover:bg-white transition-colors"
                  >
                    คลิกที่นี่เพื่อวาดลายเซ็นสด หรืออัปโหลดไฟล์รูปลายเซ็น
                  </div>
                )}
              </div>

              {/* Signature Modal */}
              <SignaturePadModal
                isOpen={showSigModal}
                onClose={() => setShowSigModal(false)}
                onSave={(sig) => setSignatureUrl(sig)}
                initialSignature={signatureUrl}
                title="ลงลายมือชื่อผู้ขอลา (Signature)"
              />

              <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={closeLeaveForm}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-medium"
                >
                  ยกเลิก
                </button>
                {editingRequest && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteDuplicate(editingRequest).then(deleted => { if (deleted) closeLeaveForm(); })}
                    className="mr-auto px-4 py-2 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold"
                  >
                    ลบใบลานี้
                  </button>
                )}
                <button
                  type="submit"
                  disabled={submittingLeave}
                  className="px-6 py-2.5 rounded-xl bg-emerald-600 text-white font-semibold hover:bg-emerald-700 shadow-md shadow-emerald-200 flex items-center gap-1.5 disabled:cursor-wait disabled:opacity-60"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {submittingLeave ? 'กำลังบันทึก กรุณารอสักครู่…' : editingRequest ? 'บันทึกการแก้ไข' : 'บันทึกและส่งแบบใบลา'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: View Details & Approvals */}
      {selectedRequest && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-3xl w-full p-4 sm:p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200 max-h-[96dvh] sm:max-h-[92vh] overflow-y-auto">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-100">
              <div className="flex items-start sm:items-center gap-2 min-w-0">
                <div className="p-2 rounded-xl bg-emerald-50 text-emerald-700 shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-slate-800 break-words">
                    แบบใบลาป่วย ลากิจส่วนตัว ลาคลอดบุตร (เลขที่ {selectedRequest.id})
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-500 break-words">
                    เขียนที่: {selectedRequest.writtenAt} | ยื่นเมื่อ: {selectedRequest.createdAt}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 w-full sm:w-auto shrink-0">
                <button
                  onClick={() => {
                    const requestToPrint = selectedRequest;
                    setSelectedRequest(null);
                    setPrintRequest(requestToPrint);
                  }}
                  className="flex items-center justify-center gap-1 px-3.5 py-2 sm:py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm shadow-emerald-200 whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  พิมพ์ PDF
                </button>
                <button
                  onClick={() => setSelectedRequest(null)}
                  className="text-slate-400 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="py-4 space-y-4 text-xs">
              <div className="p-3 sm:p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-slate-700 [&>div]:min-w-0 [&>div]:break-words">
                  <div><strong>ข้าพเจ้า:</strong> {selectedRequest.userName} ({selectedRequest.userPosition})</div>
                  <div><strong>สังกัด:</strong> {selectedRequest.organization}</div>
                  <div><strong>ขอลาประเภท:</strong> <span className="font-bold text-emerald-700">{getLeaveTypeLabel(selectedRequest.leaveType, selectedRequest.otherLeaveDetails).label}</span></div>
                  <div><strong>เหตุผลการลา:</strong> {selectedRequest.reason}</div>
                  <div><strong>ระยะเวลาลา:</strong> {selectedRequest.startDate} ถึง {selectedRequest.endDate} ({selectedRequest.totalDays} วัน)</div>
                  {selectedRequest.leaveSchedule?.some(day => day.period !== 'none') && <div><strong>ช่วงเวลาลา:</strong> {selectedRequest.leaveSchedule.filter(day => day.period !== 'none').map(day => `${day.date} ${leavePeriodLabels[day.period]}`).join(', ')}</div>}
                  <div><strong>เบอร์โทรศัพท์ติดต่อ:</strong> {selectedRequest.contactPhone || '-'}</div>
                  <div className="sm:col-span-2"><strong>สถานที่ติดต่อระหว่างลา:</strong> {selectedRequest.contactAddress || '-'}</div>
                </div>
              </div>
              {!!selectedRequest.reviewReturns?.length && (
                <section className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4">
                  <h4 className="font-bold">ประวัติส่งกลับให้ตรวจสอบใหม่</h4>
                  {selectedRequest.reviewReturns.map((event, index) => (
                    <div key={index}>
                      <p>{event.returnedBy} · {new Date(event.returnedAt).toLocaleString('th-TH')}</p>
                      {event.previousReviewer && <p>ผู้ตรวจครั้งก่อน {event.previousReviewer}</p>}
                      <p className="whitespace-pre-wrap break-words">{event.reason}</p>
                    </div>
                  ))}
                </section>
              )}
              {currentUser.id === getLeaveApprover(pipelinesConfig, 'secretary_ack')
                && selectedRequest.status === 'pending' && selectedRequest.currentStage === 'deputy_approval'
                && selectedRequest.adminReview?.status === 'approved' && !selectedRequest.deputyApproval && !selectedRequest.directorApproval && (
                <details key={selectedRequest.id} className="rounded-xl border border-amber-200 p-4">
                  <summary className="cursor-pointer font-bold text-amber-900">ส่งกลับให้ผู้ตรวจสอบใหม่</summary>
                  <form className="mt-3 space-y-2" onSubmit={async event => {
                    event.preventDefault();
                    const reason = String(new FormData(event.currentTarget).get('reason') ?? '').trim();
                    if (!reason || returningLeave) return;
                    setReturningLeave(true);
                    try {
                      const updated = await returnLeaveToReviewer(selectedRequest.id, reason, selectedRequest.requestVersion ?? 1);
                      if (updated) setSelectedRequest(current => current?.id === updated.id ? updated : current);
                    } finally {
                      setReturningLeave(false);
                    }
                  }}>
                    <label className="block">เหตุผลที่ส่งกลับ
                      <textarea name="reason" required maxLength={500} rows={2} className="mt-1 block w-full rounded-lg border border-slate-300 p-2" />
                    </label>
                    <button type="submit" disabled={returningLeave} className="rounded-lg bg-amber-700 px-3 py-2 font-bold text-white disabled:opacity-50">
                      {returningLeave ? 'กำลังบันทึก…' : 'ยืนยันส่งกลับ'}
                    </button>
                  </form>
                </details>
              )}
              {selectedRequest.cancellation && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="font-bold">ยกเลิกใบลาแล้ว</p>
                  <p>โดย {selectedRequest.cancellation.byName} · {new Date(selectedRequest.cancellation.at).toLocaleString('th-TH')}</p>
                  <p className="whitespace-pre-wrap break-words">เหตุผล {selectedRequest.cancellation.reason}</p>
                </div>
              )}
              {currentUser.role === 'director' && selectedRequest.status === 'approved' && (
                <details key={selectedRequest.id} className="rounded-xl border border-rose-200 p-4">
                  <summary className="cursor-pointer font-bold text-rose-700">ยกเลิกใบลา</summary>
                  <form className="mt-3 space-y-2" onSubmit={async event => {
                    event.preventDefault();
                    const reason = String(new FormData(event.currentTarget).get('reason') ?? '').trim();
                    if (!reason || cancellingLeave) return;
                    setCancellingLeave(true);
                    try {
                      const updated = await cancelApprovedLeave(selectedRequest.id, reason);
                      if (updated) setSelectedRequest(current => current?.id === updated.id ? updated : current);
                    } finally {
                      setCancellingLeave(false);
                    }
                  }}>
                    <label className="block">
                      เหตุผลการยกเลิกใบลาทั้งฉบับ
                      <textarea name="reason" required maxLength={500} rows={2} className="mt-1 block w-full rounded-lg border border-slate-300 p-2" />
                    </label>
                    <button type="submit" disabled={cancellingLeave} className="rounded-lg bg-rose-700 px-3 py-2 font-bold text-white disabled:opacity-50">
                      {cancellingLeave ? 'กำลังบันทึก…' : 'ยืนยันยกเลิกใบลา'}
                    </button>
                  </form>
                </details>
              )}
              {selectedRequest.attachments && selectedRequest.attachments.length > 0 && (
                <div className="p-4 rounded-2xl bg-blue-50 border border-blue-200 space-y-2">
                  <h4 className="font-bold text-blue-900">📎 เอกสารแนบประกอบใบลา ({selectedRequest.attachments.length})</h4>
                  {selectedRequest.attachments.map((file, index) => (
                    <button type="button" key={`${file.name}-${index}`} onClick={() => setPreviewAttachment(file)} className="block w-full text-left bg-white rounded-lg px-3 py-2 text-blue-700 hover:bg-blue-100 text-xs">
                      📄 {file.type === 'medical' ? 'ใบรับรองแพทย์' : file.type === 'period_exchange' ? 'ใบแลกคาบ' : 'เอกสารอื่น ๆ'} — {file.name}
                    </button>
                  ))}
                </div>
              )}

              {previewAttachment && (
                <div className="fixed inset-0 z-[80] bg-slate-950/70 flex items-center justify-center p-2 sm:p-4" onClick={() => setPreviewAttachment(null)}>
                  <div className="bg-white rounded-2xl w-full max-w-4xl h-[92dvh] sm:h-[85vh] min-w-0 overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
                    <div className="h-12 px-4 border-b flex items-center justify-between font-bold text-slate-800">
                      <span className="min-w-0 truncate pr-3">📄 {previewAttachment.name}</span>
                      <button type="button" onClick={() => setPreviewAttachment(null)} className="shrink-0 text-slate-500 hover:text-slate-900 text-xl">×</button>
                    </div>
                    <div className="h-[calc(92dvh-3rem)] sm:h-[calc(85vh-3rem)] min-w-0 bg-slate-100 flex items-center justify-center p-1 sm:p-3">
                      {previewAttachment.dataUrl.startsWith('data:image/') ? (
                        <img src={previewAttachment.dataUrl} alt={previewAttachment.name} className="h-full w-full object-contain rounded-lg" />
                      ) : previewAttachment.dataUrl.startsWith('data:application/pdf') ? (
                        <DutyPdfPreview key={previewAttachment.dataUrl} dataUrl={previewAttachment.dataUrl} name={previewAttachment.name} />
                      ) : (
                        <div className="text-center text-slate-600"><div className="text-5xl mb-3">📄</div><p>ไฟล์นี้เป็นเอกสาร Word ไม่สามารถแสดงตัวอย่างในระบบได้</p><a href={previewAttachment.dataUrl} download={previewAttachment.name} className="inline-block mt-3 px-4 py-2 rounded-lg bg-blue-600 text-white">เปิดไฟล์เอกสาร</a></div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Approval Track */}
              <div className="border border-slate-200 rounded-2xl p-4 space-y-3">
                <h4 className="font-bold text-slate-800 flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4 text-indigo-600" />
                  ประวัติการตรวจสอบและลงนามตามสายงาน
                </h4>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="font-semibold text-slate-800">3. ผู้ตรวจสอบใบลา{leaveReviewerName ? ` (${leaveReviewerName})` : ''}</div>
                  {selectedRequest.adminReview ? (
                    <div className="text-emerald-700 font-medium mt-1">
                      ✓ ตรวจสอบโดย: {selectedRequest.adminReview.approvedBy} ({selectedRequest.adminReview.date})
                    </div>
                  ) : (
                    <div className="text-amber-600 mt-1">⏳ รอการตรวจสอบสถิติวันลา</div>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="font-semibold text-slate-800">2. รองผู้อำนวยการโรงเรียนมกุฎเมืองราชวิทยาลัย</div>
                  {selectedRequest.deputyApproval ? (
                    <div className="text-emerald-700 font-medium mt-1">
                      ✓ ความเห็นชอบโดย: {selectedRequest.deputyApproval.approvedBy} ({selectedRequest.deputyApproval.date})
                    </div>
                  ) : (
                    <div className="text-amber-600 mt-1">⏳ รอ รอง ผอ.โรงเรียน พิจารณา</div>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="font-semibold text-slate-800">3. ผู้อำนวยการโรงเรียนมกุฎเมืองราชวิทยาลัย</div>
                  {selectedRequest.directorApproval ? (
                    <div className="text-emerald-700 font-medium mt-1">
                      ✓ คำสั่งการ: {selectedRequest.directorApproval.status === 'approved' ? 'อนุญาต' : 'ไม่อนุญาต'} โดย {selectedRequest.directorApproval.approvedBy} ({selectedRequest.directorApproval.date})
                    </div>
                  ) : (
                    <div className="text-amber-600 mt-1">⏳ รอผู้อำนวยการลงนามคำสั่ง</div>
                  )}
                </div>
              </div>

              {/* Action Buttons for Approver with Digital Signature */}
              {activeApprovalStage && activeApprovalDetails && (
                <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-100 space-y-3">
                  <div className="font-bold text-indigo-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <span>{activeApprovalDetails.title}</span>
                    <span className="text-[11px] bg-indigo-100 text-indigo-800 px-2 py-0.5 rounded font-semibold">
                      ผู้ลงนาม: {currentUser.name}
                    </span>
                  </div>
                  <div>
                    <label className="block text-slate-700 mb-1 font-semibold">{activeApprovalDetails.commentLabel}</label>
                    <input
                      type="text"
                      value={approvalComment}
                      onChange={(e) => setApprovalComment(e.target.value)}
                      placeholder={activeApprovalDetails.placeholder}
                      className="w-full px-3 py-2 rounded-xl border border-indigo-200 bg-white outline-hidden text-xs"
                    />
                  </div>

                  {/* Approver Signature Box */}
                  <div className="p-3 rounded-xl bg-white border border-indigo-200 space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <span className="font-bold text-slate-700 text-xs">ลายมือชื่อผู้อนุมัติ/ผู้ลงนาม ({currentUser.name})</span>
                      <button
                        type="button"
                        onClick={() => setShowApproverSigModal(true)}
                        className="w-full sm:w-auto px-3 py-1.5 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 text-indigo-800 rounded-lg text-xs font-bold transition-all shadow-2xs"
                      >
                        {approverSignature ? '✏️ เปลี่ยนลายเซ็น' : '+ วาดเซ็นชื่อ / อัปโหลดรูปลายเซ็น'}
                      </button>
                    </div>

                    {approverSignature ? (
                      <div className="h-16 bg-slate-50 rounded-lg border border-emerald-300 p-1.5 flex items-center justify-center relative">
                        <img src={approverSignature} alt="Approver Signature" className="max-h-full object-contain" />
                        <span className="absolute bottom-1 right-2 text-[10px] text-emerald-700 font-bold bg-emerald-100 px-1 rounded">
                          ✓ ลงลายมือชื่อแล้ว
                        </span>
                      </div>
                    ) : (
                      <div
                        onClick={() => setShowApproverSigModal(true)}
                        className="h-14 border-2 border-dashed border-indigo-200 rounded-lg flex items-center justify-center text-indigo-600 text-xs cursor-pointer hover:bg-indigo-50/50 transition-colors"
                      >
                        ✍️ คลิกที่นี่เพื่อวาดลายเซ็นสด หรืออัปโหลดรูปลายเซ็นของท่าน
                      </div>
                    )}
                  </div>

                  <SignaturePadModal
                    isOpen={showApproverSigModal}
                    onClose={() => setShowApproverSigModal(false)}
                    onSave={(sig) => setApproverSignature(sig)}
                    initialSignature={approverSignature}
                    title={`ลงลายมือชื่อผู้อนุมัติ (${currentUser.name})`}
                  />

                  <div className="flex gap-2 justify-end pt-1">
                    <button
                      onClick={async () => {
                        if (activeApprovalStage !== 'secretary_ack' && !approverSignature) {
                          alert('กรุณาลงลายมือชื่อก่อนบันทึกผลการพิจารณา');
                          setShowApproverSigModal(true);
                          return;
                        }
                        const saved = await rejectLeaveAtStage(selectedRequest.id, activeApprovalDetails.rejectionStage, approvalComment, approverSignature, selectedRequest.requestVersion ?? 1);
                        if (!saved) return;
                        setSelectedRequest(null);
                        setApprovalComment('');
                      }}
                      className="px-4 py-2 rounded-xl bg-rose-100 text-rose-800 font-semibold hover:bg-rose-200 transition-colors"
                    >
                      {activeApprovalStage === 'director_approval' ? 'ไม่อนุญาต' : 'ไม่อนุมัติ'}
                    </button>
                    <button
                      onClick={async () => {
                        if (activeApprovalStage !== 'secretary_ack' && !approverSignature) {
                          alert('กรุณาลงลายมือชื่อก่อนบันทึกผลการพิจารณา');
                          setShowApproverSigModal(true);
                          return;
                        }
                        let saved = false;
                        if (activeApprovalStage === 'secretary_ack') {
                          saved = await acknowledgeLeaveBySecretary(selectedRequest.id, approvalComment, selectedRequest.requestVersion ?? 1);
                        } else if (activeApprovalStage === 'director_approval') {
                          saved = await approveLeaveByDirector(selectedRequest.id, approvalComment, approverSignature, selectedRequest.requestVersion ?? 1);
                        } else if (activeApprovalStage === 'deputy_approval') {
                          saved = await approveLeaveByDeputy(selectedRequest.id, approvalComment, approverSignature, selectedRequest.requestVersion ?? 1);
                        } else {
                          saved = await reviewLeaveByAdmin(selectedRequest.id, approvalComment, approverSignature, selectedRequest.requestVersion ?? 1);
                        }
                        if (!saved) return;
                        setSelectedRequest(null);
                        setApprovalComment('');
                      }}
                      className="px-5 py-2 rounded-xl bg-emerald-600 text-white font-bold hover:bg-emerald-700 transition-colors shadow-md shadow-emerald-200 flex items-center gap-1.5"
                    >
                      <Check className="w-4 h-4" />
                      <span>{activeApprovalDetails.approveLabel}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-slate-100 flex items-center justify-end">
              <button
                onClick={() => setSelectedRequest(null)}
                className="px-5 py-2 rounded-xl bg-slate-800 text-white font-semibold hover:bg-slate-900 text-xs"
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
