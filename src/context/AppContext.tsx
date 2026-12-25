'use client';

import { comparePersonnelRank } from '../lib/personnelSort';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  User,
  LeaveRequest,
  OfficialDutyRequest,
  Vehicle,
  VehicleBooking,
  MeetingRoom,
  RoomBooking,
  RepairTicket,
  SubstituteTeaching,
  StaffPortfolio,
  LessonPlan,
  AppNotification,
  SchoolNews,
  SchoolOrder,
  SchoolEvent
} from '../types';
import {
  mockUsers,
  mockVehicles,
  mockMeetingRooms,
  initialLeaveRequests,
  initialVehicleBookings,
  initialRoomBookings,
  initialRepairTickets
} from '../data/mockData';
import { PendingRequestModule, pendingRequestsApi, ApiError, adminApi, contentApi, usersApi, leavesApi, lessonPlansApi, notificationsApi, officialDutiesApi, portfoliosApi, repairsApi, roomsApi, settingsApi, substitutesApi, vehiclesApi, pipelinesApi, WorkflowPipeline, documentWorkflowsApi, eofficeApi } from '../lib/api';
import {
  getLeaveApproverForRequest,
  getOfficialDutyApprover,
  getPipelineAssignee,
} from '../config/approvalWorkflow';

export interface Toast {
  id: string;
  title?: string;
  message: string;
  type: 'success' | 'info' | 'warning' | 'error';
}

interface AppContextType {
  editPendingRequest: (module: PendingRequestModule, id: string, version: number, data: Record<string, unknown>, clientRequestId: string) => Promise<boolean>;
  currentUser: User;
  setCurrentUser: (user: User) => void;
  users: User[];
  updateUser: (user: User) => void;
  setUsersList: (users: User[]) => void;
  academicPeriod: { academicYear: string; semester: '1' | '2' };
  refreshAcademicPeriod: () => Promise<void>;
  
  // 1. Leave
  leaveRequests: LeaveRequest[];
  addLeaveRequest: (req: Omit<LeaveRequest, 'id' | 'status' | 'currentStage' | 'createdAt'>) => Promise<boolean>;
  deleteLeaveRequest: (id: string) => Promise<boolean>;
  cancelApprovedLeave: (id: string, reason: string) => Promise<LeaveRequest | null>;
  returnLeaveToReviewer: (id: string, reason: string, version: number) => Promise<LeaveRequest | null>;
  reviewLeaveByAdmin: (id: string, comment?: string, signatureUrl?: string, requestVersion?: number) => Promise<boolean>;
  acknowledgeLeaveBySecretary: (id: string, comment?: string, requestVersion?: number) => Promise<boolean>;
  approveLeaveByDeputy: (id: string, comment?: string, signatureUrl?: string, requestVersion?: number) => Promise<boolean>;
  approveLeaveByDirector: (id: string, comment?: string, signatureUrl?: string, requestVersion?: number) => Promise<boolean>;
  rejectLeaveAtStage: (id: string, stage: 'admin' | 'deputy' | 'director', comment?: string, signatureUrl?: string, requestVersion?: number) => Promise<boolean>;

  // 2. Official Duty
  officialDuties: OfficialDutyRequest[];
  addOfficialDuty: (req: Omit<OfficialDutyRequest, 'id' | 'status' | 'currentStage' | 'forwardedToAcademic' | 'substituteScheduled' | 'createdAt'>) => Promise<boolean>;
  deleteOfficialDuty: (id: string, requestVersion?: number) => Promise<boolean>;
  reviewOfficialDutyByAdmin: (id: string, comment?: string, signatureUrl?: string, requestVersion?: number) => Promise<boolean>;
  acknowledgeOfficialDutyBySecretary: (id: string, comment?: string, requestVersion?: number) => Promise<boolean>;
  approveOfficialDutyByDeputy: (id: string, comment?: string, signatureUrl?: string, requestVersion?: number) => Promise<boolean>;
  approveOfficialDutyByDirector: (id: string, comment?: string, signatureUrl?: string, requestVersion?: number) => Promise<boolean>;
  rejectOfficialDutyAtStage: (id: string, stage: 'secretary' | 'admin' | 'deputy' | 'director', comment?: string, signatureUrl?: string, requestVersion?: number) => Promise<boolean>;

  // 3. Vehicles & Workflow
  vehicles: Vehicle[];
  saveVehicle: (vehicle: Vehicle) => Promise<boolean>;
  vehicleBookings: VehicleBooking[];
  addVehicleBooking: (booking: Omit<VehicleBooking, 'id' | 'bookingStage' | 'status' | 'createdAt'>) => Promise<boolean>;
  editVehicleBooking: (id: string, booking: Omit<VehicleBooking, 'id' | 'bookingStage' | 'status' | 'createdAt'>, requestVersion: number) => Promise<boolean>;
  cancelVehicleBooking: (id: string, requestVersion: number) => Promise<boolean>;
  reviewVehicleByAdmin: (id: string, comment?: string, requestVersion?: number) => Promise<boolean>;
  allocateVehicleByDeputyBudget: (id: string, payload: {
    isRental: boolean;
    vehicleId?: string;
    rentalDetails?: string;
    rentalCost?: number;
    driverId?: string;
    comment?: string;
  }, requestVersion?: number) => Promise<boolean>;
  acknowledgeByDriver: (id: string, comment?: string, requestVersion?: number) => Promise<boolean>;
  rejectVehicleBooking: (id: string, stage: 'admin' | 'deputy' | 'driver', comment?: string, requestVersion?: number) => Promise<boolean>;

  // 4. Meeting Rooms (ผู้ขอ ➔ ผู้ดูแลห้องอนุมัติ ➔ จบการใช้ห้อง)
  rooms: MeetingRoom[];
  updateRoomManager: (roomId: string, managerIds: string[]) => Promise<void>;
  updateRoom: (roomId: string, name: string, location: string, capacity: string, image?: string) => Promise<void>;
  roomBookings: RoomBooking[];
  addRoomBooking: (booking: Omit<RoomBooking, 'id' | 'bookingStage' | 'status' | 'createdAt'>) => Promise<boolean>;
  approveRoomBookingByDeputy: (id: string, comment?: string, requestVersion?: number) => Promise<boolean>;
  approveRoomBookingByManager: (id: string, comment?: string, requestVersion?: number) => Promise<boolean>;
  completeRoomUsage: (id: string, requestVersion?: number) => Promise<boolean>;
  rejectRoomBooking: (id: string, comment?: string, requestVersion?: number) => Promise<boolean>;

  // 5. Repairs (ผู้แจ้ง ➔ หัวหน้างานอาคารสถานที่รับแจ้งมอบหมายช่าง ➔ ช่างบันทึกผล ➔ ผู้แจ้งกดยืนยัน)
  repairTickets: RepairTicket[];
  addRepairTicket: (ticket: Omit<RepairTicket, 'id' | 'repairStage' | 'status' | 'createdAt'>) => void;
  acknowledgeAndAssignRepair: (id: string, payload: { technicianId?: string; technicianName?: string; technicianIds?: string[]; technicianNames?: string[]; comment?: string }, requestVersion?: number) => Promise<boolean>;
  submitRepairReportByTechnician: (id: string, payload: { repairDetails: string; repairPhotoUrl?: string }, requestVersion?: number) => Promise<boolean>;
  confirmRepairByUser: (id: string, payload: { rating?: number; comment?: string }, requestVersion?: number) => Promise<boolean>;
  rejectRepair: (id: string, comment?: string, requestVersion?: number) => Promise<boolean>;

  // 6. Substitute (จัดสอนแทน ➔ ครูสอนแทนกดรับทราบ ➔ แจ้ง รอง ผอ.วิชาการ)
  substituteLessons: SubstituteTeaching[];
  addSubstituteLessons: (lessons: Array<Omit<SubstituteTeaching, 'id' | 'createdAt' | 'stage'>>) => Promise<boolean>;
  acknowledgeSubstitute: (id: string, requestVersion?: number) => Promise<boolean>;
  rejectSubstitute: (id: string, reason?: string, requestVersion?: number) => Promise<boolean>;
  deletePendingSubstitute: (id: string, requestVersion: number) => Promise<boolean>;
  reassignSubstitute: (id: string, substituteTeacherId: string, requestVersion?: number) => Promise<boolean>;

  // 7. Portfolio
  portfolios: StaffPortfolio[];
  addPortfolio: (item: Omit<StaffPortfolio, 'id' | 'userId' | 'userName' | 'department' | 'attachments' | 'createdAt' | 'status'>, attachments: File[]) => Promise<boolean>;
  updatePortfolio: (id: string, item: Omit<StaffPortfolio, 'id' | 'userId' | 'userName' | 'department' | 'attachments' | 'createdAt' | 'status'>, attachments: File[], removedUrls: string[]) => Promise<boolean>;

  // 8. Lesson Plans
  lessonPlans: LessonPlan[];
  addLessonPlan: (plan: Omit<LessonPlan, 'id' | 'userId' | 'userName' | 'department' | 'createdAt' | 'status'>, file?: File) => Promise<boolean>;
  reviewLessonPlan: (id: string, status: LessonPlan['status'], score?: number, comment?: string) => Promise<boolean>;

  // 9. News, Orders & Events
  schoolNews: SchoolNews[];
  updateSchoolContent: typeof contentApi.update;
  addSchoolNews: (news: Omit<SchoolNews, 'id' | 'date'>, image?: File, attachment?: File) => Promise<boolean>;
  schoolOrders: SchoolOrder[];
  addSchoolOrder: (order: Omit<SchoolOrder, 'id'>, document: File) => Promise<boolean>;
  schoolEvents: SchoolEvent[];
  addSchoolEvent: (event: Omit<SchoolEvent, 'id'>) => void;

  // Global & Notifications
  notifications: AppNotification[];
  markNotificationAsRead: (id: string) => void;
  markAllNotificationsAsRead: () => void;
  markRelatedNotificationsAsRead: (module: AppNotification['module'], relatedId: string) => void;
  toasts: Toast[];
  addToast: (message: string, type?: Toast['type'], title?: string) => void;
  removeToast: (id: string) => void;
  pendingApprovalsCount: number;
  pendingApprovalsByModule: Record<string, number>;
  pipelinesConfig: WorkflowPipeline[];
  savePipelinesConfig: (pipelines: WorkflowPipeline[]) => Promise<boolean>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);
const currentBuddhistYear = () => new Date().getFullYear() + 543;

const sanitizeClientUser = (user: User): User => {
  const sanitized = { ...user };
  delete sanitized.citizenId;
  delete sanitized.password;
  return sanitized;
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [users, setUsers] = useState<User[]>(() => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('mmv_school_users');
    }
    return mockUsers;
  });

  const updateUser = (updatedUser: User) => {
    const safeUpdatedUser = sanitizeClientUser(updatedUser);
    setUsers(prev => {
      const next = prev.map(u => u.id === safeUpdatedUser.id ? safeUpdatedUser : u);
      if (!prev.some(u => u.id === safeUpdatedUser.id)) {
        next.push(safeUpdatedUser);
      }
      return next;
    });
  };

  const setUsersList = (newUsers: User[]) => {
    const safeUsers = newUsers.map(sanitizeClientUser);
    setUsers(safeUsers);
  };
  const [currentUser, setCurrentUser] = useState<User>(mockUsers[0]);
  const now = new Date();
  const [academicPeriod, setAcademicPeriod] = useState<{ academicYear: string; semester: '1' | '2' }>({
    academicYear: String(now.getFullYear() + 543 - (now.getMonth() < 4 ? 1 : 0)),
    semester: now.getMonth() >= 4 && now.getMonth() <= 9 ? '1' : '2',
  });
  const [toasts, setToasts] = useState<Toast[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const addToast = useCallback((message: string, type: Toast['type'] = 'success', title?: string) => {
    const id = crypto.randomUUID();
    setToasts(prev => [...prev, { id, title, message, type }]);
    setTimeout(() => removeToast(id), 4000);
  }, [removeToast]);

  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>(initialLeaveRequests ?? []);
  useEffect(() => {
    let cancelled = false;
    leavesApi.list().then(data => { if (!cancelled) setLeaveRequests(data); }).catch((error: unknown) => {
      if (!cancelled && error instanceof ApiError && !['unauthenticated', 'password_change_required'].includes(error.code)) addToast(error.message, 'error');
    });
    return () => { cancelled = true; };
  }, [addToast, currentUser]);
  const [officialDuties, setOfficialDuties] = useState<OfficialDutyRequest[]>([]);
  useEffect(() => {
    const refresh = () => { void officialDutiesApi.list().then(setOfficialDuties).catch(() => undefined); };
    window.addEventListener('official-duty-followup-changed', refresh);
    return () => window.removeEventListener('official-duty-followup-changed', refresh);
  }, []);
  const [documentPendingCounts, setDocumentPendingCounts] = useState({ document_workflow: 0, eoffice: 0 });
  useEffect(() => {
    let cancelled = false;
    setDocumentPendingCounts({ document_workflow: 0, eoffice: 0 });
    const refresh = async () => {
      const [personal, eofficeDocs, books] = await Promise.allSettled([documentWorkflowsApi.list('personal'), documentWorkflowsApi.list('eoffice'), eofficeApi.list()]);
      if (cancelled) return;
      setDocumentPendingCounts(previous => {
        const waiting = (item: import('../types').DocumentWorkflow) => ['pending', 'in_review'].includes(item.status) && item.signers.some(s => s.userId === currentUser.id && s.step === item.currentStep && s.status === 'pending');
        const docCount = personal.status === 'fulfilled' ? personal.value.filter(item => !item.id.startsWith('EO-') && waiting(item)).length : previous.document_workflow;
        let officeCount = previous.eoffice;
        if (eofficeDocs.status === 'fulfilled' && books.status === 'fulfilled') {
          const docs = new Map(eofficeDocs.value.map(item => [item.id, item]));
          officeCount = books.value.filter(book => book.stage !== 'archived' && (book.tasks?.some(task => task.user_id === currentUser.id && task.status !== 'completed') || (book.workflow_id && docs.has(book.workflow_id) && waiting(docs.get(book.workflow_id)!)))).length;
        }
        return { document_workflow: docCount, eoffice: officeCount };
      });
    };
    void refresh();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, 60000);
    window.addEventListener('focus', refresh);
    window.addEventListener('workflow-task-changed', refresh);
    return () => { cancelled = true; window.clearInterval(timer); window.removeEventListener('focus', refresh); window.removeEventListener('workflow-task-changed', refresh); };
  }, [currentUser.id]);
  const [vehicles, setVehicles] = useState<Vehicle[]>(mockVehicles);
  const [vehicleBookings, setVehicleBookings] = useState<VehicleBooking[]>(initialVehicleBookings ?? []);
  useEffect(() => {
    let cancelled = false;
    officialDutiesApi.list()
      .then(data => { if (!cancelled) setOfficialDuties(data); })
      .catch((error: unknown) => {
        if (!cancelled && error instanceof ApiError && !['unauthenticated', 'password_change_required'].includes(error.code)) {
          addToast(error.message, 'error');
        }
      });
    return () => { cancelled = true; };
  }, [addToast, currentUser]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([vehiclesApi.listFleet(), vehiclesApi.listBookings()])
      .then(([serverVehicles, serverBookings]) => {
        if (!cancelled) {
          setVehicles(serverVehicles);
          setVehicleBookings(serverBookings);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled && error instanceof ApiError && !['unauthenticated', 'password_change_required'].includes(error.code)) {
          addToast(error.message, 'error');
        }
      });
    return () => { cancelled = true; };
  }, [addToast, currentUser]);
  const [rooms, setRooms] = useState<MeetingRoom[]>(mockMeetingRooms);

  const updateRoomManager = async (roomId: string, managerIds: string[]) => {
    try {
      await roomsApi.updateManager(roomId, managerIds);
      const freshRooms = await roomsApi.listRooms();
      setRooms(freshRooms);
      addToast(`กำหนดผู้ดูแลห้องประชุมเรียบร้อยแล้ว`, 'success');
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถกำหนดผู้ดูแลห้องได้', 'error');
    }
  };

  const updateRoom = async (roomId: string, name: string, location: string, capacity: string, image?: string) => {
    try {
      await roomsApi.updateRoom(roomId, name, location, capacity, image);
      const freshRooms = await roomsApi.listRooms();
      setRooms(freshRooms);
      addToast('บันทึกข้อมูลอาคาร/สถานที่เรียบร้อยแล้ว', 'success');
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถบันทึกข้อมูลอาคาร/สถานที่ได้', 'error');
    }
  };
  const [roomBookings, setRoomBookings] = useState<RoomBooking[]>(initialRoomBookings ?? []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([roomsApi.listRooms(), roomsApi.listBookings()])
      .then(([serverRooms, serverBookings]) => {
        if (!cancelled) {
          setRooms(serverRooms);
          setRoomBookings(serverBookings);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled && error instanceof ApiError && !['unauthenticated', 'password_change_required'].includes(error.code)) {
          addToast(error.message, 'error');
        }
      });
    return () => { cancelled = true; };
  }, [addToast, currentUser]);

  // MySQL is the only source of truth for workflow assignments.
  const [pipelinesConfig, setPipelinesConfig] = useState<WorkflowPipeline[]>([]);

  useEffect(() => {
    if (!currentUser) return;
    let cancelled = false;
    pipelinesApi.listPipelines()
      .then((serverPipes) => {
        if (!cancelled && serverPipes && serverPipes.length > 0) {
          setPipelinesConfig(serverPipes);
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [currentUser]);

  const savePipelinesConfig = async (pipelines: WorkflowPipeline[]): Promise<boolean> => {
    try {
      await pipelinesApi.savePipelines(pipelines);
      // Read back from the server so the UI only reports success for the
      // configuration that was actually persisted, never a local optimistic copy.
      const confirmed = await pipelinesApi.listPipelines();
      if (!confirmed.length) throw new ApiError('เซิร์ฟเวอร์ไม่ส่งค่าขั้นตอนกลับมา', 500, 'pipeline_not_persisted');
      setPipelinesConfig(confirmed);
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถบันทึกขั้นตอนการอนุมัติได้', 'error');
      return false;
    }
  };

  const [repairTickets, setRepairTickets] = useState<RepairTicket[]>(initialRepairTickets);
  useEffect(() => {
    let cancelled = false;
    const loadRepairs = () => repairsApi.list().then(data => { if (!cancelled) setRepairTickets(data); }).catch((error: unknown) => {
      if (!cancelled && error instanceof ApiError && !['unauthenticated', 'password_change_required'].includes(error.code)) addToast(error.message, 'error');
    });
    void loadRepairs();
    // ผู้รับผิดชอบอาจเปิดระบบค้างไว้ก่อนมีการมอบหมายงาน จึงต้องดึงรายการ
    // ใหม่เป็นระยะ ไม่ให้แจ้งเตือนมาแล้วแต่ตารางยังคงเป็นข้อมูลเก่า
    const timer = window.setInterval(() => void loadRepairs(), 15000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [addToast, currentUser]);

  const saveVehicle = async (vehicle: Vehicle): Promise<boolean> => {
    try {
      const saved = await vehiclesApi.saveFleet(vehicle);
      setVehicles(prev => prev.some(item => item.id === saved.id)
        ? prev.map(item => item.id === saved.id ? saved : item)
        : [...prev, saved]);
      addToast('บันทึกข้อมูลรถยนต์ลงฐานข้อมูลเรียบร้อยแล้ว', 'success');
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถบันทึกข้อมูลรถยนต์ได้', 'error');
      return false;
    }
  };
  const [substituteLessons, setSubstituteLessons] = useState<SubstituteTeaching[]>([]);
  const deletePendingSubstitute = async (id: string, requestVersion: number) => {
    try {
      await substitutesApi.deletePending(id, requestVersion);
      setSubstituteLessons(previous => previous.filter(lesson => lesson.id !== id));
      addToast('ลบรายการจัดสอนแทนแล้ว', 'success');
      return true;
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'ลบรายการจัดสอนแทนไม่สำเร็จ', 'error');
      return false;
    }
  };

  useEffect(() => {
    let cancelled = false;
    substitutesApi.list()
      .then(data => { if (!cancelled) setSubstituteLessons(data); })
      .catch((error: unknown) => {
        if (!cancelled && error instanceof ApiError && !['unauthenticated', 'password_change_required'].includes(error.code)) {
          addToast(error.message, 'error');
        }
      });
    return () => { cancelled = true; };
  }, [addToast, currentUser]);
  const [portfolios, setPortfolios] = useState<StaffPortfolio[]>([]);
  useEffect(() => {
    let cancelled = false;
    portfoliosApi.list()
      .then(data => { if (!cancelled) setPortfolios(data); })
      .catch((error: unknown) => {
        if (!cancelled && error instanceof ApiError && !['unauthenticated', 'password_change_required'].includes(error.code)) {
          addToast(error.message, 'error');
        }
      });
    return () => { cancelled = true; };
  }, [addToast, currentUser]);
  const [lessonPlans, setLessonPlans] = useState<LessonPlan[]>([]);
  useEffect(() => {
    let cancelled = false;
    lessonPlansApi.list()
      .then(data => { if (!cancelled) setLessonPlans(data); })
      .catch((error: unknown) => {
        if (!cancelled && error instanceof ApiError && !['unauthenticated', 'password_change_required'].includes(error.code)) addToast(error.message, 'error');
      });
    return () => { cancelled = true; };
  }, [addToast, currentUser]);
  const [schoolNews, setSchoolNews] = useState<SchoolNews[]>([]);
  const [schoolOrders, setSchoolOrders] = useState<SchoolOrder[]>([]);
  const [schoolEvents, setSchoolEvents] = useState<SchoolEvent[]>([]);

  useEffect(() => {
    let cancelled = false;
    contentApi.list().then(({ news, orders }) => {
      if (!cancelled) {
        setSchoolNews(news);
        setSchoolOrders(orders);
      }
    }).catch((error: unknown) => {
      if (!cancelled && error instanceof ApiError && !['unauthenticated', 'password_change_required'].includes(error.code)) {
        addToast(error.message, 'error');
      }
    });
    return () => { cancelled = true; };
  }, [addToast, currentUser]);

  const updateSchoolContent: typeof contentApi.update = async (kind, id, fields) => {
    const saved = await contentApi.update(kind, id, fields);
    if ('orderNumber' in saved) {
      setSchoolOrders(previous => previous.map(item => item.id === id ? saved : item));
    } else {
      setSchoolNews(previous => previous.map(item => item.id === id ? saved : item));
    }
    addToast('บันทึกการแก้ไขแล้ว', 'success');
    return saved;
  };

  const addSchoolNews = async (news: Omit<SchoolNews, 'id' | 'date'>, image?: File, attachment?: File): Promise<boolean> => {
    try {
      const item = await contentApi.createNews(news, image, attachment);
      setSchoolNews(prev => [item, ...prev.filter(existing => existing.id !== item.id)]);
      addToast('เผยแพร่ข่าวประชาสัมพันธ์และบันทึกลงฐานข้อมูลแล้ว', 'success');
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถบันทึกข่าวประชาสัมพันธ์ได้', 'error');
      return false;
    }
  };

  const addSchoolOrder = async (order: Omit<SchoolOrder, 'id'>, document: File): Promise<boolean> => {
    try {
      const item = await contentApi.createOrder(order, document);
      setSchoolOrders(prev => [item, ...prev.filter(existing => existing.id !== item.id)]);
      addToast(`เผยแพร่คำสั่ง ${order.orderNumber} และบันทึกลงฐานข้อมูลแล้ว`, 'success');
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถบันทึกคำสั่งโรงเรียนได้', 'error');
      return false;
    }
  };

  const addSchoolEvent = (event: Omit<SchoolEvent, 'id'>) => {
    const newId = `evt-${crypto.randomUUID()}`;
    const item: SchoolEvent = { ...event, id: newId };
    setSchoolEvents(prev => [...prev, item]);
    addToast('เพิ่มกิจกรรมในปฏิทินเรียบร้อยแล้ว', 'success');
  };
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  useEffect(() => {
    let cancelled = false;
    const refreshOnReturn = () => {
      if (document.visibilityState !== 'visible') return;
      void Promise.allSettled([leavesApi.list(), officialDutiesApi.list(), vehiclesApi.listBookings(), roomsApi.listBookings(), repairsApi.list(), substitutesApi.list()]).then(results => {
        if (cancelled) return;
        const [leaves, duties, vehiclesResult, roomsResult, repairs, substitutes] = results;
        if (leaves.status === 'fulfilled') setLeaveRequests(leaves.value);
        if (duties.status === 'fulfilled') setOfficialDuties(duties.value);
        if (vehiclesResult.status === 'fulfilled') setVehicleBookings(vehiclesResult.value);
        if (roomsResult.status === 'fulfilled') setRoomBookings(roomsResult.value);
        if (repairs.status === 'fulfilled') setRepairTickets(repairs.value);
        if (substitutes.status === 'fulfilled') setSubstituteLessons(substitutes.value);
      });
    };
    window.addEventListener('focus', refreshOnReturn);
    const timer = window.setInterval(refreshOnReturn, 120000);
    return () => { cancelled = true; window.clearInterval(timer); window.removeEventListener('focus', refreshOnReturn); };
  }, [currentUser.id]);
  useEffect(() => {
    let cancelled = false;
    const load = () => notificationsApi.list().then(data => { if (!cancelled) setNotifications(data); }).catch(() => undefined);
    void load();
    const timer = window.setInterval(() => void load(), 30000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [currentUser]);

  useEffect(() => {
    let cancelled = false;
    usersApi.list()
      .then(serverUsers => {
        if (!cancelled) {
          setUsersList(serverUsers);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled && error instanceof ApiError && !['unauthenticated', 'password_change_required'].includes(error.code)) {
          addToast(`โหลดข้อมูลบัญชีบุคลากรจาก users ไม่สำเร็จ: ${error.message}`, 'error');
        }
      });
    return () => { cancelled = true; };
  }, [addToast, currentUser]);
  const markNotificationAsRead = (id: string) => {
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
    void notificationsApi.markRead(id).catch(() => undefined);
  };
  const markAllNotificationsAsRead = () => {
    setNotifications(prev => prev.map(notification => notification.read ? notification : { ...notification, read: true }));
    void notificationsApi.markAllRead().catch(() => undefined);
  };

  // 1. Leave Handlers
  const addLeaveRequest = async (req: Omit<LeaveRequest, 'id' | 'status' | 'currentStage' | 'createdAt'>): Promise<boolean> => {
    try {
      const created = await leavesApi.create(req);
      setLeaveRequests(prev => [created, ...prev.filter(item => item.id !== created.id)]);
      addToast(`ยื่นแบบใบลาเลขที่ ${created.id} เรียบร้อยแล้ว และส่งการแจ้งเตือนแล้ว`, 'success');
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถส่งใบลาได้', 'error');
      return false;
    }
  };

  const returnLeaveToReviewer = async (id: string, reason: string, version: number): Promise<LeaveRequest | null> => {
    try {
      const updated = await leavesApi.returnToReviewer(id, reason, version);
      setLeaveRequests(previous => previous.map(item => item.id === id ? updated : item));
      addToast('ส่งใบลากลับให้ตรวจสอบใหม่แล้ว', 'success');
      return updated;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ส่งใบลากลับไม่สำเร็จ', 'error');
      return null;
    }
  };

  const cancelApprovedLeave = async (id: string, reason: string): Promise<LeaveRequest | null> => {
    try {
      const updated = await leavesApi.cancelApproved(id, reason);
      setLeaveRequests(previous => previous.map(item => item.id === id ? updated : item));
      addToast('ยกเลิกใบลาและแจ้งผู้เกี่ยวข้องแล้ว', 'success');
      return updated;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถยกเลิกใบลาได้', 'error');
      return null;
    }
  };

  const deleteLeaveRequest = async (id: string): Promise<boolean> => {
    try {
      await leavesApi.delete(id);
      setLeaveRequests(prev => prev.filter(req => req.id !== id));
      addToast('ลบใบลาที่ส่งซ้ำแล้ว และไม่นำรายการนี้ไปรวมในสถิติ', 'success');
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถลบใบลาได้', 'error');
      return false;
    }
  };

  const reviewLeaveByAdmin = async (id: string, comment?: string, signatureUrl?: string, requestVersion = 1): Promise<boolean> => {
    const request = leaveRequests.find(item => item.id === id);
    if (currentUser.id !== getLeaveApproverForRequest(pipelinesConfig, 'admin_review', request)) {
      addToast('รายการนี้ไม่ใช่ขั้นตอนลงนามของคุณ', 'error');
      return false;
    }
    try {
      const updated = await leavesApi.update('review', id, comment, signatureUrl, undefined, requestVersion);
      setLeaveRequests(prev => prev.map(req => req.id === id ? updated : req));
      addToast('ลงนามตรวจสอบแล้ว และแจ้งเตือนผู้พิจารณาลำดับถัดไป', 'info');
      return true;
    } catch (error) { addToast(error instanceof ApiError ? error.message : 'บันทึกผลไม่สำเร็จ', 'error'); return false; }
  };

  const acknowledgeLeaveBySecretary = async (id: string, comment?: string, requestVersion = 1): Promise<boolean> => {
    const request = leaveRequests.find(item => item.id === id);
    if (currentUser.id !== getLeaveApproverForRequest(pipelinesConfig, 'secretary_ack', request)) {
      addToast('รายการนี้ไม่ใช่ขั้นตอนรับทราบของคุณ', 'error');
      return false;
    }
    try {
      const updated = await leavesApi.update('acknowledge_secretary', id, comment, undefined, 'secretary_ack', requestVersion);
      setLeaveRequests(prev => prev.map(req => req.id === id ? updated : req));
      addToast('เลขานุการรับทราบแล้ว และส่งต่อผู้ตรวจสอบใบลา', 'info');
      return true;
    } catch (error) { addToast(error instanceof ApiError ? error.message : 'บันทึกการรับทราบไม่สำเร็จ', 'error'); return false; }
  };

  const approveLeaveByDeputy = async (id: string, comment?: string, signatureUrl?: string, requestVersion = 1): Promise<boolean> => {
    const request = leaveRequests.find(item => item.id === id);
    if (currentUser.id !== getLeaveApproverForRequest(pipelinesConfig, 'deputy_approval', request)) {
      addToast('รายการนี้ไม่ใช่ขั้นตอนลงนามของคุณ', 'error');
      return false;
    }
    try {
      const updated = await leavesApi.update('approve_deputy', id, comment, signatureUrl, undefined, requestVersion);
      setLeaveRequests(prev => prev.map(req => req.id === id ? updated : req));
      addToast('ลงนามเห็นชอบแล้ว และแจ้งเตือนผู้อำนวยการ', 'info');
      return true;
    } catch (error) { addToast(error instanceof ApiError ? error.message : 'บันทึกผลไม่สำเร็จ', 'error'); return false; }
  };

  const approveLeaveByDirector = async (id: string, comment?: string, signatureUrl?: string, requestVersion = 1): Promise<boolean> => {
    const request = leaveRequests.find(item => item.id === id);
    if (currentUser.id !== getLeaveApproverForRequest(pipelinesConfig, 'director_approval', request)) {
      addToast('รายการนี้ไม่ใช่ขั้นตอนลงนามของคุณ', 'error');
      return false;
    }
    try {
      const updated = await leavesApi.update('approve_director', id, comment, signatureUrl, undefined, requestVersion);
      setLeaveRequests(prev => prev.map(req => req.id === id ? updated : req));
      addToast('อนุมัติใบลาแล้ว และส่ง Push Notification ให้ผู้ยื่นแล้ว', 'success');
      return true;
    } catch (error) { addToast(error instanceof ApiError ? error.message : 'บันทึกผลไม่สำเร็จ', 'error'); return false; }
  };

  const rejectLeaveAtStage = async (id: string, stage: 'admin' | 'deputy' | 'director', comment?: string, signatureUrl?: string, requestVersion = 1): Promise<boolean> => {
    const expectedStage = stage === 'admin' ? 'admin_review' : stage === 'deputy' ? 'deputy_approval' : 'director_approval';
    const request = leaveRequests.find(item => item.id === id);
    if (currentUser.id !== getLeaveApproverForRequest(pipelinesConfig, expectedStage, request)) {
      addToast('รายการนี้ไม่ใช่ขั้นตอนลงนามของคุณ', 'error');
      return false;
    }
    try {
      const updated = await leavesApi.update('reject', id, comment, signatureUrl || currentUser.signatureUrl, expectedStage, requestVersion);
      setLeaveRequests(prev => prev.map(req => req.id === id ? updated : req));
      addToast('บันทึกผลและแจ้งผู้ยื่นแล้ว', 'warning');
      return true;
    } catch (error) { addToast(error instanceof ApiError ? error.message : 'บันทึกผลไม่สำเร็จ', 'error'); return false; }
  };

  const editPendingRequest = async (module: PendingRequestModule, id: string, version: number, data: Record<string, unknown>, clientRequestId: string): Promise<boolean> => {
    try {
      const changed = await pendingRequestsApi.update(module, id, version, data, clientRequestId);
      if (module === 'leave') setLeaveRequests(await leavesApi.list());
      if (module === 'official_duty') setOfficialDuties(await officialDutiesApi.list());
      if (module === 'room') setRoomBookings(await roomsApi.listBookings());
      if (module === 'repair') setRepairTickets(await repairsApi.list());
      if (module === 'substitute') setSubstituteLessons(await substitutesApi.list());
      addToast(changed ? 'บันทึกฉบับแก้ไขแล้ว และแจ้งผู้รับผิดชอบให้ตรวจข้อมูลล่าสุด' : 'ข้อมูลตรงกับฉบับล่าสุดแล้ว', 'success');
      return true;
    } catch (error) { addToast(error instanceof Error ? error.message : 'แก้ไขไม่สำเร็จ กรุณาโหลดใหม่', 'error'); return false; }
  };

  // 2. Official Duty Handlers
  const addOfficialDuty = async (req: Omit<OfficialDutyRequest, 'id' | 'status' | 'currentStage' | 'forwardedToAcademic' | 'substituteScheduled' | 'createdAt'>): Promise<boolean> => {
    try {
      const created = await officialDutiesApi.create(req);
      setOfficialDuties(prev => [created, ...prev.filter(item => item.id !== created.id)]);
      addToast(`ยื่นคำขอไปราชการเลขที่ ${created.id} สำเร็จ และส่งการแจ้งเตือนแล้ว`, 'success');
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถส่งคำขอไปราชการได้', 'error');
      return false;
    }
  };

  const deleteOfficialDuty = async (id: string, requestVersion = 1): Promise<boolean> => {
    try {
      await officialDutiesApi.delete(id, requestVersion);
      setOfficialDuties(prev => prev.filter(duty => duty.id !== id));
      addToast('ลบคำขอไปราชการแล้ว', 'success');
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ลบคำขอไปราชการไม่สำเร็จ', 'error');
      return false;
    }
  };

  const reviewOfficialDutyByAdmin = async (id: string, comment?: string, signatureUrl?: string, requestVersion = 1): Promise<boolean> => {
    if (currentUser.id !== getOfficialDutyApprover(pipelinesConfig, 'admin_review')) {
      addToast('รายการนี้ไม่ใช่ขั้นตอนลงนามของคุณ', 'error');
      return false;
    }
    try {
      const updated = await officialDutiesApi.update('review', id, comment, signatureUrl, undefined, requestVersion);
      setOfficialDuties(prev => prev.map(duty => duty.id === id ? updated : duty));
      addToast('ลงนามตรวจสอบแล้ว และแจ้งเตือน รอง ผอ.กลุ่มบริหารงานบุคคล', 'info');
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'บันทึกผลไม่สำเร็จ', 'error');
      return false;
    }
  };

  const acknowledgeOfficialDutyBySecretary = async (id: string, comment?: string, requestVersion = 1): Promise<boolean> => {
    if (currentUser.id !== getOfficialDutyApprover(pipelinesConfig, 'secretary_ack')) {
      addToast('รายการนี้ไม่ใช่ขั้นตอนรับทราบของคุณ', 'error'); return false;
    }
    try {
      const updated = await officialDutiesApi.update('acknowledge_secretary', id, comment, undefined, 'secretary_ack', requestVersion);
      setOfficialDuties(prev => prev.map(duty => duty.id === id ? updated : duty));
      addToast('เลขานุการรับทราบแล้ว และส่งต่อรองผู้อำนวยการ', 'info'); return true;
    } catch (error) { addToast(error instanceof ApiError ? error.message : 'บันทึกการรับทราบไม่สำเร็จ', 'error'); return false; }
  };

  const approveOfficialDutyByDeputy = async (id: string, comment?: string, signatureUrl?: string, requestVersion = 1): Promise<boolean> => {
    if (currentUser.id !== getOfficialDutyApprover(pipelinesConfig, 'deputy_approval')) {
      addToast('รายการนี้ไม่ใช่ขั้นตอนลงนามของคุณ', 'error');
      return false;
    }
    try {
      const updated = await officialDutiesApi.update('approve_deputy', id, comment, signatureUrl, undefined, requestVersion);
      setOfficialDuties(prev => prev.map(duty => duty.id === id ? updated : duty));
      addToast('ลงนามเห็นชอบแล้ว และแจ้งเตือนผู้อำนวยการ', 'info');
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'บันทึกผลไม่สำเร็จ', 'error');
      return false;
    }
  };

  const approveOfficialDutyByDirector = async (id: string, comment?: string, signatureUrl?: string, requestVersion = 1): Promise<boolean> => {
    if (currentUser.id !== getOfficialDutyApprover(pipelinesConfig, 'director_approval')) {
      addToast('รายการนี้ไม่ใช่ขั้นตอนลงนามของคุณ', 'error');
      return false;
    }
    try {
      const updated = await officialDutiesApi.update('approve_director', id, comment, signatureUrl, undefined, requestVersion);
      setOfficialDuties(prev => prev.map(duty => duty.id === id ? updated : duty));
      addToast('อนุมัติแล้ว และส่ง Push Notification ให้ผู้ยื่นแล้ว', 'success');
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'บันทึกผลไม่สำเร็จ', 'error');
      return false;
    }
  };

  const rejectOfficialDutyAtStage = async (id: string, stage: 'secretary' | 'admin' | 'deputy' | 'director', comment?: string, signatureUrl?: string, requestVersion = 1): Promise<boolean> => {
    const expectedStage = stage === 'secretary' ? 'secretary_ack' : stage === 'admin' ? 'admin_review' : stage === 'deputy' ? 'deputy_approval' : 'director_approval';
    if (currentUser.id !== getOfficialDutyApprover(pipelinesConfig, expectedStage)) {
      addToast('รายการนี้ไม่ใช่ขั้นตอนลงนามของคุณ', 'error');
      return false;
    }
    try {
      const updated = await officialDutiesApi.update('reject', id, comment, signatureUrl, expectedStage, requestVersion);
      setOfficialDuties(prev => prev.map(duty => duty.id === id ? updated : duty));
      addToast('บันทึกผลและแจ้งผู้ยื่นแล้ว', 'warning');
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'บันทึกผลไม่สำเร็จ', 'error');
      return false;
    }
  };

  // 3. Vehicle Booking & Allocation Workflow
  const addVehicleBooking = async (booking: Omit<VehicleBooking, 'id' | 'bookingStage' | 'status' | 'createdAt'>): Promise<boolean> => {
    try {
      const created = await vehiclesApi.create(booking);
      setVehicleBookings(prev => [created, ...prev.filter(item => item.id !== created.id)]);
      addToast(`ยื่นคำขอใช้รถเลขที่ ${created.id} สำเร็จ และส่งการแจ้งเตือนแล้ว`, 'success');
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถส่งคำขอใช้รถได้', 'error');
      return false;
    }
  };

  const editVehicleBooking = async (id: string, booking: Omit<VehicleBooking, 'id' | 'bookingStage' | 'status' | 'createdAt'>, requestVersion: number): Promise<boolean> => {
    try {
      const updated = await vehiclesApi.updateRequest(id, booking, requestVersion);
      setVehicleBookings(prev => prev.map(item => item.id === id ? updated : item));
      addToast('บันทึกคำขอเดิมแล้ว หากข้อมูลเปลี่ยนแปลงจะส่งตรวจสอบใหม่และแจ้งผู้เกี่ยวข้อง', 'success');
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถแก้ไขคำขอใช้รถได้', 'error');
      return false;
    }
  };

  const cancelVehicleBooking = async (id: string, requestVersion: number): Promise<boolean> => {
    try {
      const updated = await vehiclesApi.cancelRequest(id, requestVersion);
      setVehicleBookings(prev => prev.map(item => item.id === id ? updated : item));
      addToast('ยกเลิกคำขอใช้รถแล้ว', 'success');
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถยกเลิกคำขอใช้รถได้', 'error');
      return false;
    }
  };

  const reviewVehicleByAdmin = async (id: string, comment?: string, requestVersion = 1): Promise<boolean> => {
    try {
      const updated = await vehiclesApi.review(id, comment, requestVersion);
      setVehicleBookings(prev => prev.map(booking => booking.id === id ? updated : booking));
      addToast('ผู้ตรวจสอบรับทราบแล้ว ➔ ส่งต่อรองผู้อำนวยการเพื่ออนุมัติและจัดสรรรถ', 'success');
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถบันทึกผลการตรวจสอบได้', 'error');
      return false;
    }
  };
  const markRelatedNotificationsAsRead = useCallback((module: AppNotification['module'], relatedId: string) => {
    setNotifications(prev => {
      if (!prev.some(notification => !notification.read && notification.module === module && notification.relatedId === relatedId)) return prev;
      return prev.map(notification => notification.module === module && notification.relatedId === relatedId ? { ...notification, read: true } : notification);
    });
    void notificationsApi.markRelatedRead(module, relatedId).catch(() => undefined);
  }, []);

  const refreshAcademicPeriod = useCallback(async () => {
    const settings = await settingsApi.list();
    const school = settings.school as { year?: string; semester?: string } | undefined;
    if (school?.year && (school.semester === '1' || school.semester === '2')) {
      setAcademicPeriod({ academicYear: school.year, semester: school.semester });
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    settingsApi.list()
      .then(settings => {
        const school = settings.school as { year?: string; semester?: string } | undefined;
        if (!cancelled && school?.year && (school.semester === '1' || school.semester === '2')) {
          setAcademicPeriod({ academicYear: school.year, semester: school.semester });
        }
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [currentUser]);

  const allocateVehicleByDeputyBudget = async (id: string, payload: {
    isRental: boolean;
    vehicleId?: string;
    rentalDetails?: string;
    rentalCost?: number;
    driverId?: string;
    comment?: string;
  }, requestVersion = 1): Promise<boolean> => {
    try {
      const updated = await vehiclesApi.allocate(id, payload, requestVersion);
      setVehicleBookings(prev => prev.map(booking => booking.id === id ? updated : booking));
      addToast(`จัดสรรรถเรียบร้อย และแจ้งผู้ขอกับพนักงานขับรถแล้ว`, 'success');
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถจัดสรรรถได้', 'error');
      return false;
    }
  };

  const acknowledgeByDriver = async (id: string, comment?: string, requestVersion = 1): Promise<boolean> => {
    try {
      const updated = await vehiclesApi.driverAck(id, comment, requestVersion);
      setVehicleBookings(prev => prev.map(booking => booking.id === id ? updated : booking));
      addToast('คนขับรถรับทราบงานแล้ว และแจ้งผลให้ผู้ขอใช้รถเรียบร้อย', 'success');
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถยืนยันรับงานได้', 'error');
      return false;
    }
  };

  const rejectVehicleBooking = async (id: string, _stage: 'admin' | 'deputy' | 'driver', comment?: string, requestVersion = 1): Promise<boolean> => {
    try {
      const updated = await vehiclesApi.reject(id, comment, requestVersion);
      setVehicleBookings(prev => prev.map(booking => booking.id === id ? updated : booking));
      addToast('ไม่อนุมัติคำขอใช้รถและแจ้งผู้ยื่นแล้ว', 'warning');
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถบันทึกผลได้', 'error');
      return false;
    }
  };

  // 4. Meeting Room Handlers (ผู้ขอจอง ➔ ผู้ดูแลห้องอนุมัติรับทราบ ➔ จบการใช้ห้อง)
  const addRoomBooking = async (booking: Omit<RoomBooking, 'id' | 'bookingStage' | 'status' | 'createdAt'>) => {
    try {
      const saved = await roomsApi.create(booking);
      setRoomBookings(prev => [saved, ...prev]);
      addToast(`ยื่นคำขอใช้อาคารสถานที่ ${saved.id} สำเร็จ`, 'success');
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถบันทึกคำขอได้', 'error');
      return false;
    }
  };

  const updateBookingStatus = async (action: 'approve_deputy' | 'approve' | 'reject' | 'complete', id: string, comment?: string, requestVersion = 1) => {
    try {
      const saved = await roomsApi.updateBooking(action, id, comment, requestVersion);
      setRoomBookings(prev => prev.map(room => room.id === id ? saved : room));
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถอัปเดตรายการได้', 'error');
      return false;
    }
  };

  const approveRoomBookingByDeputy = async (id: string, comment?: string, requestVersion = 1) => {
    const success = await updateBookingStatus('approve_deputy', id, comment, requestVersion);
    if (success) addToast('รองฝ่ายทั่วไปอนุมัติคำขอแล้ว รอผู้ดูแลสถานที่ยืนยัน', 'success');
    return success;
  };

  const approveRoomBookingByManager = async (id: string, comment?: string, requestVersion = 1) => {
    const success = await updateBookingStatus('approve', id, comment, requestVersion);
    if (success) addToast('ผู้ดูแลสถานที่อนุมัติคำขอแล้ว — พร้อมใช้งาน', 'success');
    return success;
  };

  const completeRoomUsage = async (id: string, requestVersion = 1) => {
    const success = await updateBookingStatus('complete', id, undefined, requestVersion);
    if (success) addToast('จบการใช้อาคารสถานที่เรียบร้อยแล้ว', 'info');
    return success;
  };

  const rejectRoomBooking = async (id: string, comment?: string, requestVersion = 1) => {
    const success = await updateBookingStatus('reject', id, comment, requestVersion);
    if (success) addToast('ปฏิเสธคำขอใช้อาคารสถานที่', 'warning');
    return success;
  };

  // 5. Repair Handlers with 2-Track Notification Routing (โสตทัศนูปกรณ์/ไอที vs อาคารสถานที่)
  const addRepairTicket = (ticket: Omit<RepairTicket, 'id' | 'repairStage' | 'status' | 'createdAt'>) => {
    const newId = `RP-${currentBuddhistYear()}-${String(repairTickets.length + 1).padStart(3, '0')}`;
    const today = new Date().toISOString().split('T')[0];
    const newTicket: RepairTicket = {
      ...ticket,
      id: newId,
      repairStage: 'reported',
      status: 'pending',
      createdAt: today
    };
    setRepairTickets(prev => [newTicket, ...prev]);
    void repairsApi.create(ticket).then(created => {
      setRepairTickets(prev => [created, ...prev.filter(item => item.id !== newId)]);
      addToast(`แจ้งซ่อมรหัส ${created.id} สำเร็จ และบันทึกลงฐานข้อมูลแล้ว`, 'success');
    }).catch((error: unknown) => {
      setRepairTickets(prev => prev.filter(item => item.id !== newId));
      addToast(error instanceof ApiError ? error.message : 'บันทึกรายการแจ้งซ่อมลงฐานข้อมูลไม่สำเร็จ', 'error');
    });

    // The API is the source of truth for notifications. Do not show a local
    // success notification before the database insert succeeds.
  };

  const acknowledgeAndAssignRepair = async (id: string, payload: { technicianId?: string; technicianName?: string; technicianIds?: string[]; technicianNames?: string[]; comment?: string }, requestVersion = 1): Promise<boolean> => {
    const ticket = repairTickets.find(item => item.id === id);
    if (!ticket) return false;
    const isAV = ticket.category === 'audio_visual' || ticket.category === 'computer_network';
    const pipelineId = isAV ? 'pipe-repair-av' : 'pipe-repair-build';
    const fallbackManagerId = isAV ? 'MMV18' : 'MMV03';
    const managerId = getPipelineAssignee(pipelinesConfig, pipelineId, 2, fallbackManagerId);
    if (currentUser.id !== managerId) {
      addToast(isAV ? 'รายการนี้ไม่ใช่ขั้นตอนดำเนินการของผู้ดูแลโสตฯ/ไอที' : 'รายการนี้ต้องให้รองผู้อำนวยการที่กำหนดเป็นผู้มอบหมายงาน', 'error');
      return false;
    }
    try {
      const updated = await repairsApi.update('acknowledge_assign', id, payload, requestVersion);
      setRepairTickets(prev => prev.map(item => item.id === id ? updated : item));
      addToast(isAV
        ? 'รับแจ้งแล้ว ➔ เริ่มดำเนินการซ่อมได้ทันที'
        : `บันทึกลงฐานข้อมูลแล้ว ➔ มอบหมาย ${(updated.assignedTechnicians || [updated.assignedTechnician || payload.technicianName]).filter(Boolean).join(', ')}`, 'success');
      return true;
    } catch (error: unknown) {
      addToast(error instanceof ApiError ? error.message : 'บันทึกการมอบหมายลงฐานข้อมูลไม่สำเร็จ', 'error');
      return false;
    }
  };

  const submitRepairReportByTechnician = async (id: string, payload: { repairDetails: string; repairPhotoUrl?: string }, requestVersion = 1): Promise<boolean> => {
    try {
      const updated = await repairsApi.update('technician_report', id, payload, requestVersion);
      setRepairTickets(prev => prev.map(item => item.id === id ? updated : item));
      addToast('บันทึกผลการซ่อมและรูปงานลงฐานข้อมูลแล้ว ➔ ส่งแจ้งเตือนผู้แจ้งตรวจรับ', 'success');
      return true;
    } catch (error: unknown) {
      addToast(error instanceof ApiError ? error.message : 'บันทึกผลการซ่อมลงฐานข้อมูลไม่สำเร็จ', 'error');
      return false;
    }
  };

  const confirmRepairByUser = async (id: string, payload: { rating?: number; comment?: string }, requestVersion = 1): Promise<boolean> => {
    try {
      const updated = await repairsApi.update('confirm', id, payload, requestVersion);
      setRepairTickets(prev => prev.map(item => item.id === id ? updated : item));
      addToast('บันทึกการตรวจรับลงฐานข้อมูลแล้ว (ปิดงานซ่อมสมบูรณ์)', 'success');
      return true;
    } catch (error: unknown) {
      addToast(error instanceof ApiError ? error.message : 'บันทึกการตรวจรับลงฐานข้อมูลไม่สำเร็จ', 'error');
      return false;
    }
  };

  const rejectRepair = async (id: string, comment?: string, requestVersion = 1): Promise<boolean> => {
    try {
      const updated = await repairsApi.update('reject', id, { comment }, requestVersion);
      setRepairTickets(prev => prev.map(item => item.id === id ? updated : item));
      addToast('บันทึกการปฏิเสธลงฐานข้อมูลแล้ว', 'warning');
      return true;
    } catch (error: unknown) {
      addToast(error instanceof ApiError ? error.message : 'บันทึกการปฏิเสธลงฐานข้อมูลไม่สำเร็จ', 'error');
      return false;
    }
  };

  // 6. Substitute (จัดสอนแทน ➔ แจ้งครูสอนแทนทราบ ➔ สรุปการสอนแทน ➔ แจ้ง รอง ผอ.วิชาการ)
  const addSubstituteLessons = async (lessons: Array<Omit<SubstituteTeaching, 'id' | 'createdAt' | 'stage'>>): Promise<boolean> => {
    const substituteManagerId = getPipelineAssignee(pipelinesConfig, 'pipe-substitute', 1, 'MMV90');
    const canManage = currentUser.role === 'admin' || currentUser.id === substituteManagerId;
    if (!canManage) {
      addToast('เฉพาะผู้รับผิดชอบงานวิชาการหรือผู้ดูแลระบบเท่านั้นที่จัดครูสอนแทนได้', 'error');
      return false;
    }
    if (lessons.length === 0) return false;
    try {
      const created = await substitutesApi.createBatch(lessons);
      setSubstituteLessons(prev => [...created, ...prev]);
      const officialDutyIds = new Set(lessons.map(lesson => lesson.officialDutyId).filter(Boolean));
      if (officialDutyIds.size > 0) {
        setOfficialDuties(prev => prev.map(d => officialDutyIds.has(d.id)
          ? { ...d, substituteScheduled: true, currentStage: 'completed' }
          : d));
      }
      addToast(`จัดสอนแทนสำเร็จ ${created.length} คาบ และส่งแจ้งเตือนแยกตามคาบแล้ว`, 'success');
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถบันทึกการจัดสอนแทนได้', 'error');
      return false;
    }
  };

  const acknowledgeSubstitute = async (id: string, requestVersion = 1): Promise<boolean> => {
    try {
      const updated = await substitutesApi.acknowledge(id, requestVersion);
      setSubstituteLessons(prev => prev.map(s => s.id === id ? updated : s));
      addToast('รับทราบการสอนแทนเรียบร้อย และแจ้งผู้รับผิดชอบงานวิชาการแล้ว', 'success');
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถยืนยันรับทราบการสอนแทนได้', 'error');
      return false;
    }
  };

  // 7. Portfolio
  const updatePortfolio: AppContextType['updatePortfolio'] = async (id, item, attachments, removedUrls) => {
    try {
      const saved = await portfoliosApi.update(id, item, attachments, removedUrls);
      setPortfolios(prev => prev.map(existing => existing.id === saved.id ? saved : existing));
      addToast('แก้ไขผลงานเรียบร้อยแล้ว', 'success');
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถแก้ไขผลงานได้', 'error');
      return false;
    }
  };
  const addPortfolio = async (
    item: Omit<StaffPortfolio, 'id' | 'userId' | 'userName' | 'department' | 'attachments' | 'createdAt' | 'status'>,
    attachments: File[],
  ): Promise<boolean> => {
    try {
      const saved = await portfoliosApi.create(item, attachments);
      setPortfolios(prev => [saved, ...prev.filter(existing => existing.id !== saved.id)]);
      addToast(`บันทึกผลงาน "${item.title}" เข้าสู่แฟ้มรายบุคคลแล้ว`, 'success');
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถบันทึกผลงานได้', 'error');
      return false;
    }
  };

  const rejectSubstitute = async (id: string, reason?: string, requestVersion = 1): Promise<boolean> => {
    try {
      const updated = await substitutesApi.reject(id, reason, requestVersion);
      setSubstituteLessons(prev => prev.map(s => s.id === id ? updated : s));
      addToast('ปฏิเสธการสอนแทนแล้ว และแจ้งผู้จัดให้เลือกครูท่านอื่น', 'warning');
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถปฏิเสธการสอนแทนได้', 'error');
      return false;
    }
  };

  const reassignSubstitute = async (id: string, substituteTeacherId: string, requestVersion = 1): Promise<boolean> => {
    try {
      const updated = await substitutesApi.reassign(id, substituteTeacherId, requestVersion);
      setSubstituteLessons(prev => prev.map(s => s.id === id ? updated : s));
      addToast(`เลือก ${updated.substituteTeacherName} สอนแทนและส่งแจ้งเตือนใหม่แล้ว`, 'success');
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถเลือกครูผู้สอนแทนคนใหม่ได้', 'error');
      return false;
    }
  };

  // 8. Lesson Plans
  const addLessonPlan = async (plan: Omit<LessonPlan, 'id' | 'userId' | 'userName' | 'department' | 'createdAt' | 'status'>, file?: File): Promise<boolean> => {
    try {
      const saved = await lessonPlansApi.create(plan, file);
      setLessonPlans(prev => [saved, ...prev.filter(existing => existing.id !== saved.id)]);
      addToast(`ส่งแผนการจัดการเรียนรู้ ${plan.subjectCode} และบันทึกลงฐานข้อมูลแล้ว`, 'success');
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถบันทึกแผนการสอนได้', 'error');
      return false;
    }
  };

  const reviewLessonPlan = async (id: string, status: LessonPlan['status'], score?: number, comment?: string): Promise<boolean> => {
    try {
      const saved = await lessonPlansApi.review(id, status, score, comment);
      setLessonPlans(prev => prev.map(plan => plan.id === id ? saved : plan));
      addToast(`ประเมินแผนการสอนรหัส ${id} เรียบร้อยแล้ว`, 'info');
      return true;
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถบันทึกผลประเมินได้', 'error');
      return false;
    }
  };

  const userId = currentUser.id;
  const pendingApprovalsByModule: Record<string, number> = {
    leave: leaveRequests.filter(l => l.status === 'pending' && getLeaveApproverForRequest(pipelinesConfig, l.currentStage, l) === userId).length,
    official_duty: officialDuties.filter(o => (o.status === 'pending' && getOfficialDutyApprover(pipelinesConfig, o.currentStage) === userId) || (o.status === 'approved' && !o.secretaryCompletedAt && getOfficialDutyApprover(pipelinesConfig, 'secretary_ack') === userId)).length,
    vehicle: vehicleBookings.filter(v => (v.status === 'pending' && ((v.bookingStage === 'admin_review' && getPipelineAssignee(pipelinesConfig, 'pipe-vehicle', 2, 'MMV47') === userId) || (v.bookingStage === 'deputy_budget_allocation' && getPipelineAssignee(pipelinesConfig, 'pipe-vehicle', 3, 'MMV04') === userId))) || (v.bookingStage === 'driver_ack' && v.assignedDriverId === userId)).length,
    room: roomBookings.filter(r => (r.bookingStage === 'pending_deputy' && getPipelineAssignee(pipelinesConfig, 'pipe-room', 2, 'MMV03') === userId) || (r.bookingStage === 'pending_manager' && (getPipelineAssignee(pipelinesConfig, 'pipe-room', 3, 'MMV03') === userId || rooms.find(room => room.id === r.roomId)?.managerIds?.includes(userId) || rooms.find(room => room.id === r.roomId)?.managerId === userId))).length,
    repair: repairTickets.filter(r => (r.repairStage === 'reported' && getPipelineAssignee(pipelinesConfig, ['audio_visual', 'computer_network'].includes(r.category) ? 'pipe-repair-av' : 'pipe-repair-build', 2, ['audio_visual', 'computer_network'].includes(r.category) ? 'MMV18' : 'MMV03') === userId) || (r.repairStage === 'head_acknowledged' && (r.assignedTechnicianId === userId || r.assignedTechnicianIds?.includes(userId))) || (r.repairStage === 'repaired_pending_confirm' && r.userId === userId)).length,
    substitute: substituteLessons.filter(s => !s.officialDutyId && ((s.stage === 'pending_ack' && s.substituteTeacherId === userId) || (s.stage === 'rejected' && getPipelineAssignee(pipelinesConfig, 'pipe-substitute', 1, 'MMV90') === userId))).length,
    ...documentPendingCounts,
  };
  const pendingApprovalsCount = Object.values(pendingApprovalsByModule)
    .reduce((total, count) => total + count, 0);

  return (
    <AppContext.Provider
      value={{
        editPendingRequest,
        currentUser,
        setCurrentUser,
        users: [...users].sort(comparePersonnelRank),
        academicPeriod,
        refreshAcademicPeriod,
      updateUser,
      setUsersList,
        leaveRequests,
        addLeaveRequest,
        deleteLeaveRequest,
        cancelApprovedLeave,
        returnLeaveToReviewer,
        reviewLeaveByAdmin,
        acknowledgeLeaveBySecretary,
        approveLeaveByDeputy,
        approveLeaveByDirector,
        rejectLeaveAtStage,
        officialDuties,
        addOfficialDuty,
        deleteOfficialDuty,
        reviewOfficialDutyByAdmin,
        acknowledgeOfficialDutyBySecretary,
        approveOfficialDutyByDeputy,
        approveOfficialDutyByDirector,
        rejectOfficialDutyAtStage,
        vehicles,
        saveVehicle,
        vehicleBookings,
        addVehicleBooking,
        editVehicleBooking,
        cancelVehicleBooking,
        reviewVehicleByAdmin,
        allocateVehicleByDeputyBudget,
        acknowledgeByDriver,
        rejectVehicleBooking,
        rooms,
        updateRoomManager,
        updateRoom,
        roomBookings,
        addRoomBooking,
        approveRoomBookingByDeputy,
        approveRoomBookingByManager,
        completeRoomUsage,
        rejectRoomBooking,
        repairTickets,
        addRepairTicket,
        acknowledgeAndAssignRepair,
        submitRepairReportByTechnician,
        confirmRepairByUser,
        rejectRepair,
        substituteLessons,
        addSubstituteLessons,
        acknowledgeSubstitute,
        rejectSubstitute,
        deletePendingSubstitute,
        reassignSubstitute,
        portfolios,
        addPortfolio,
        updatePortfolio,
        lessonPlans,
        addLessonPlan,
        reviewLessonPlan,
        schoolNews,
        updateSchoolContent,
        addSchoolNews,
        schoolOrders,
        addSchoolOrder,
        schoolEvents,
        addSchoolEvent,
        notifications,
        markNotificationAsRead,
        markAllNotificationsAsRead,
        markRelatedNotificationsAsRead,
        toasts,
        addToast,
        removeToast,
        pendingApprovalsCount,
        pendingApprovalsByModule,
        pipelinesConfig,
        savePipelinesConfig
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
