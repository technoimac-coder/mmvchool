'use client';

import { getPersonnelOptions, keepCurrentOption } from '../../lib/personnelOptions';
import { comparePersonnelRank } from '../../lib/personnelSort';

import React, { useState, useEffect } from 'react';
import Image from 'next/image';
import { useApp } from '../../context/AppContext';
import { User, UserAssignment, Vehicle, MeetingRoom } from '../../types';
import { adminApi, ApiError, diagnosticsApi, settingsApi, SchoolSettings, SystemDiagnostics } from '../../lib/api';
import { saveDocumentBlob } from '../../lib/document-reader';
import type { exportDocumentSemester as exportSemesterArchive } from '../../lib/document-semester-archive';
import { SearchableTeacherSelect } from '../SearchableTeacherSelect';
import { LineDeliveryPanel } from '../LineDeliveryPanel';
import {
  ShieldCheck,
  Users,
  Settings,
  Database,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  Search,
  Lock,
  UserCheck,
  Building,
  Calendar,
  Save,
  Download,
  Upload,
  RefreshCw,
  Edit3,
  Plus,
  Trash2,
  Check,
  X,
  Car,
  CalendarDays,
  Briefcase,
  Wrench,
  BookOpen,
  Sparkles,
  ClipboardList,
  Layers,
  FileSpreadsheet,
  Bell
} from 'lucide-react';

type NotificationChannelSettings = { line: boolean; push: boolean };
type NotificationSettings = Record<string, NotificationChannelSettings>;

const notificationModules = [
  { key: 'leave', label: 'ระบบลาออนไลน์' },
  { key: 'official_duty', label: 'ขออนุญาตไปราชการ' },
  { key: 'vehicle', label: 'ขอใช้รถส่วนกลาง' },
  { key: 'facility', label: 'ขอใช้อาคารสถานที่' },
  { key: 'room_booking', label: 'จองห้องประชุม' },
  { key: 'substitute', label: 'จัดครูสอนแทน' },
  { key: 'document_workflow', label: 'ส่งเอกสาร/ลงนามออนไลน์' },
  { key: 'eoffice', label: 'สารบรรณ e-Office' },
  { key: 'incoming_book', label: 'หนังสือเข้า' },
  { key: 'repair', label: 'แจ้งซ่อมบำรุง' },
] as const;

const defaultNotificationSettings: NotificationSettings = Object.fromEntries(
  notificationModules.map(({ key }) => [key, { line: true, push: true }])
) as NotificationSettings;

export interface ApprovalStep {
  stepNumber: number;
  stepName: string;
  assignedUserId: string;
  assignedUserIds?: string[];
  description: string;
}

export interface WorkflowPipeline {
  id: string;
  systemName: string;
  icon: string;
  color: string;
  steps: ApprovalStep[];
}

interface AdminVehicle {
  id: string;
  plateNumber: string;
  province: string;
  model: string;
  type: string;
  driverId: string;
  driverName: string;
  driverPhone: string;
  status: string;
  seats: number;
}

interface AdminRoom {
  id: string;
  name: string;
  capacity: string;
  building: string;
  managerId: string;
  managerName: string;
  managerIds?: string[];
  amenities: string[];
}

interface AuditLog {
  id: string;
  userId: string;
  user: string;
  action: string;
  details: string;
  type: string;
  createdAt: string;
}

export const AdminConsoleModule: React.FC = () => {
  const {
    users,
    updateUser,
    setUsersList,
    currentUser,
    addToast,
    vehicles: fleetVehicles,
    saveVehicle,
    rooms,
    updateRoomManager,
    updateRoom,
    pipelinesConfig,
    savePipelinesConfig,
    refreshAcademicPeriod,
    academicPeriod,
  } = useApp();
  const [schoolSaving, setSchoolSaving] = useState(false);
  const [archiveReminder, setArchiveReminder] = useState<{ year: string; semesters: string[] } | null>(null);
  const [schoolArchiveProgress, setSchoolArchiveProgress] = useState('');
  const [archiveResult, setArchiveResult] = useState<Awaited<ReturnType<typeof exportSemesterArchive>> | null>(null);
  const [archiveYear, setArchiveYear] = useState('');
  const [archiveSemester, setArchiveSemester] = useState('');
  const { personnelPositions, personnelDepartments, personnelWorkGroups } = getPersonnelOptions(users);

  const [activeTab, setActiveTab] = useState<'workflows' | 'fleet' | 'rooms' | 'users' | 'school' | 'backup' | 'logs' | 'line' | 'notifications'>('workflows');
  const [searchQuery, setSearchQuery] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [pipelineSaveStatus, setPipelineSaveStatus] = useState<Record<string, 'saving' | 'saved' | 'error'>>({});
  const [systemDiagnostics, setSystemDiagnostics] = useState<SystemDiagnostics | null>(null);
  const [diagnosticsLoading, setDiagnosticsLoading] = useState(false);
  const [notificationSettings, setNotificationSettings] = useState<NotificationSettings>(defaultNotificationSettings);
  const [notificationSaving, setNotificationSaving] = useState(false);

  // -------------------------------------------------------------
  // 1. ขั้นตอนการอนุมัติแต่ละระบบ (Approval Workflow Pipeline)
  // -------------------------------------------------------------
  const initialPipelines: WorkflowPipeline[] = [
    {
      id: 'pipe-leave',
      systemName: 'ระบบการลา (ลาป่วย / ลากิจ / ลาพักผ่อน)',
      icon: '📋',
      color: 'emerald',
      steps: [
        { stepNumber: 1, stepName: 'ผู้ยื่นใบลา', assignedUserId: '', description: 'ครูผู้ขอลากรอกข้อมูลในระบบ' },
        { stepNumber: 2, stepName: 'เลขานุการ รับทราบใบลา', assignedUserId: 'MMV14', description: 'เลขานุการรับทราบข้อมูลผู้ลา แล้วส่งต่อให้ผู้ตรวจสอบใบลา' },
        { stepNumber: 3, stepName: 'ผู้ตรวจสอบใบลา', assignedUserId: 'MMV14', description: 'ตรวจสอบวันลาคงเหลือ สถิติการลา และข้อมูลถูกต้อง' },
        { stepNumber: 4, stepName: 'รองผู้อำนวยการ พิจารณาอนุญาต', assignedUserId: 'MMV04', description: 'รอง ผอ. พิจารณาและลงนามอนุญาต' },
        { stepNumber: 5, stepName: 'ผู้อำนวยการ อนุมัติขั้นสุดท้าย', assignedUserId: 'MMV01', description: 'ผอ. ลงนามอนุมัติคำสั่ง' }
      ]
    },
    {
      id: 'pipe-leave-foreign',
      systemName: 'การตั้งค่าย่อย: ใบลากลุ่มงาน English Program',
      icon: '🇬🇧',
      color: 'blue',
      steps: [
        { stepNumber: 1, stepName: 'หัวหน้า English Program ตรวจสอบใบลา', assignedUserId: 'MMV11', description: 'ใช้แทนผู้ตรวจสอบใบลาขั้นที่ 2 เฉพาะกรณีผู้ยื่นเป็นครูต่างชาติในกลุ่มงาน English Program จากนั้นส่งต่อรองผู้อำนวยการและผู้อำนวยการตามเดิม' }
      ]
    },
    {
      id: 'pipe-vehicle',
      systemName: 'ระบบขอใช้รถยนต์ส่วนกลาง',
      icon: '🚗',
      color: 'blue',
      steps: [
        { stepNumber: 1, stepName: 'ผู้ยื่นคำขอใช้รถ', assignedUserId: '', description: 'ครูกรอกแบบฟอร์มขอใช้รถ' },
        { stepNumber: 2, stepName: 'ผู้ตรวจสอบ รับทราบ', assignedUserId: 'MMV47', description: 'ตรวจสอบรายละเอียดคำขอและส่งต่อรองผู้อำนวยการ' },
        { stepNumber: 3, stepName: 'รองผู้อำนวยการ อนุมัติและจัดสรรรถ', assignedUserId: 'MMV04', description: 'อนุมัติ จัดสรรรถและผู้ขับรถ หรือเลือกเช่ารถเมื่อรถไม่เพียงพอ' },
        { stepNumber: 4, stepName: 'แจ้งไปยังผู้ขับรถ', assignedUserId: '', description: 'ระบบแจ้งเตือนผู้ขับรถอัตโนมัติเฉพาะกรณีใช้รถของโรงเรียน' }
      ]
    },
    {
      id: 'pipe-duty',
      systemName: 'ระบบขออนุญาตไปราชการ',
      icon: '✈️',
      color: 'indigo',
      steps: [
        { stepNumber: 1, stepName: 'ผู้ยื่นคำขอไปราชการ', assignedUserId: '', description: 'ครูกรอกบันทึกข้อความขอไปราชการ' },
        { stepNumber: 2, stepName: 'เลขานุการ รับทราบคำขอไปราชการ', assignedUserId: 'MMV14', description: 'เลขานุการรับทราบและส่งต่อรองผู้อำนวยการ' },
        { stepNumber: 3, stepName: 'รองผู้อำนวยการ ตรวจสอบงบประมาณและเสนอความเห็น', assignedUserId: 'MMV04', description: 'ตรวจสอบงบประมาณ ความเหมาะสม แผนงาน และเสนอความเห็นในขั้นตอนเดียว' },
        { stepNumber: 4, stepName: 'ผู้อำนวยการ อนุมัติคำสั่ง', assignedUserId: 'MMV01', description: 'ผอ. ลงนามคำสั่งไปราชการ' }
      ]
    },
    {
      id: 'pipe-repair-av',
      systemName: 'ระบบแจ้งซ่อมโสตทัศนูปกรณ์ & ไอที',
      icon: '🖥️',
      color: 'purple',
      steps: [
        { stepNumber: 1, stepName: 'ผู้แจ้งซ่อม', assignedUserId: '', description: 'ครู/บุคลากร กรอกรายละเอียดแจ้งซ่อมโสตฯ/ไอทีในระบบ' },
        { stepNumber: 2, stepName: 'ผู้ดูแลโสตทัศนูปกรณ์และไอที รับแจ้งและดำเนินการซ่อม', assignedUserId: 'MMV18', description: 'ผู้ดูแลโสตฯ/ไอทีหนึ่งคนรับแจ้ง ดำเนินการซ่อม และบันทึกผล' },
        { stepNumber: 3, stepName: 'เมื่อซ่อมเสร็จแจ้งกลับไปยัง [ผู้แจ้งซ่อม] จบงาน', assignedUserId: '', description: 'ระบบแจ้งความคืบหน้าแจ้งกลับไปยังผู้แจ้งซ่อมเพื่อปิดงานอัตโนมัติ' }
      ]
    },
    {
      id: 'pipe-repair-build',
      systemName: 'ระบบแจ้งซ่อมอาคารสถานที่ & สาธารณูปโภค',
      icon: '🔧',
      color: 'emerald',
      steps: [
        { stepNumber: 1, stepName: 'ผู้แจ้งซ่อม', assignedUserId: '', description: 'ครู/บุคลากร กรอกรายละเอียดแจ้งซ่อมอาคารสถานที่ในระบบ' },
        { stepNumber: 2, stepName: 'รองผู้อำนวยการฝ่ายบริหารทั่วไป รับแจ้งและมอบหมายงาน', assignedUserId: 'MMV03', description: 'รองผู้อำนวยการรับแจ้ง ตรวจสอบ และมอบหมายผู้ดำเนินการซ่อม' },
        { stepNumber: 3, stepName: 'ผู้ดำเนินการซ่อมอาคารสถานที่', assignedUserId: 'MMV20', description: 'ผู้รับผิดชอบบันทึกผลการดำเนินการเมื่อซ่อมเสร็จ' }
      ]
    },
    {
      id: 'pipe-substitute',
      systemName: 'ระบบจัดครูสอนแทน',
      icon: '👨‍🏫',
      color: 'teal',
      steps: [
        { stepNumber: 1, stepName: 'ผู้จัดตารางสอนแทน', assignedUserId: 'MMV90', description: 'เจ้าหน้าที่วิชาการจัดครูผู้รับมอบหมายสอนแทนตามคาบ' },
        { stepNumber: 2, stepName: 'แจ้งครูผู้รับมอบหมายสอนแทน', assignedUserId: '', description: 'ระบบแจ้งเตือนไปยังครูผู้รับมอบหมายสอนแทนโดยอัตโนมัติ' },
        { stepNumber: 3, stepName: 'รองผู้อำนวยการฝ่ายวิชาการ รับทราบ', assignedUserId: 'MMV02', description: 'ระบบแจ้งรองผู้อำนวยการฝ่ายวิชาการให้รับทราบ' }
      ]
    },
    {
      id: 'pipe-room',
      systemName: 'ระบบขอใช้อาคารสถานที่',
      icon: '🏢',
      color: 'amber',
      steps: [
        { stepNumber: 1, stepName: 'ผู้ขอใช้อาคารสถานที่', assignedUserId: '', description: 'ครู/ฝ่ายงาน ยื่นคำขอใช้อาคารสถานที่ (ระบบส่งต่อเสนอความเห็นรองฝ่ายทั่วไป)' },
        { stepNumber: 2, stepName: 'เลขานุการ รับทราบ', assignedUserId: 'MMV14', description: 'เลขานุการรับทราบคำขอใช้สถานที่และส่งต่อขั้นตอนถัดไป' },
        { stepNumber: 3, stepName: 'ผู้ดูแลอาคารสถานที่/เครื่องเสียง ยืนยันความพร้อม', assignedUserId: 'MMV03', description: 'ผู้ดูแลสถานที่ตรวจสอบความถูกต้อง ตรวจสอบความพร้อมของระบบและกดรับทราบเพื่อพร้อมใช้งาน' },
        { stepNumber: 4, stepName: 'แจ้งกลับมายังผู้ขอใช้ จบงาน', assignedUserId: '', description: 'ระบบแจ้งความคืบหน้าแจ้งกลับไปยังผู้ขอใช้เพื่อรับทราบและจบงาน' }
      ]
    },
    {
      id: 'pipe-leave-summary',
      systemName: 'สิทธิ์ดูสรุปวันลา',
      icon: '📅',
      color: 'emerald',
      steps: Array.from({ length: 5 }, (_, index) => ({ stepNumber: index + 1, stepName: `ผู้ดูสรุปวันลาคนที่ ${index + 1}`, assignedUserId: '', description: 'ดูและพิมพ์สรุปวันลาของบุคลากรทุกคน (ไม่มีสิทธิ์อนุมัติใบลาเพิ่ม)' }))
    },
    {
      id: 'pipe-room-report',
      systemName: 'สิทธิ์ผู้ดูแลรายงานขอใช้สถานที่',
      icon: '📊',
      color: 'blue',
      steps: Array.from({ length: 5 }, (_, index) => ({ stepNumber: index + 1, stepName: `ผู้ดูแลรายงานสถานที่คนที่ ${index + 1}`, assignedUserId: '', description: 'ดูและส่งออกรายงานสถานที่ (ไม่มีสิทธิ์อนุมัติเพิ่ม)' }))
    },
    {
      id: 'pipe-duty-report',
      systemName: 'สิทธิ์ผู้ดูแลรายงานการไปราชการ',
      icon: '📊',
      color: 'blue',
      steps: Array.from({ length: 5 }, (_, index) => ({ stepNumber: index + 1, stepName: `ผู้ดูแลรายงานคนที่ ${index + 1}`, assignedUserId: '', description: 'ดูและส่งออกรายงานไปราชการ (ไม่มีสิทธิ์อนุมัติเพิ่ม)' }))
    },
    {
      id: 'pipe-document-review',
      systemName: 'สิทธิ์เมนูผู้ตรวจสอบเอกสาร',
      icon: '📚',
      color: 'violet',
      steps: [
        { stepNumber: 1, stepName: 'ผู้ตรวจสอบเอกสารคนที่ 1', assignedUserId: 'MMV02', description: 'ได้รับสิทธิ์ดูรายการเอกสารของครูทุกคนเพื่อตรวจสอบเวลาส่ง' },
        { stepNumber: 2, stepName: 'ผู้ตรวจสอบเอกสารคนที่ 2', assignedUserId: '', description: 'สิทธิ์เสริม (ไม่ใช่ลำดับการอนุมัติ)' },
        { stepNumber: 3, stepName: 'ผู้ตรวจสอบเอกสารคนที่ 3', assignedUserId: '', description: 'สิทธิ์เสริม (ไม่ใช่ลำดับการอนุมัติ)' },
        { stepNumber: 4, stepName: 'ผู้ตรวจสอบเอกสารคนที่ 4', assignedUserId: '', description: 'สิทธิ์เสริม (ไม่ใช่ลำดับการอนุมัติ)' },
        { stepNumber: 5, stepName: 'ผู้ตรวจสอบเอกสารคนที่ 5', assignedUserId: '', description: 'สิทธิ์เสริม (ไม่ใช่ลำดับการอนุมัติ)' }
      ]
    }
  ];

  const pipelines = pipelinesConfig.length > 0 ? pipelinesConfig : initialPipelines;

  const savePipelines = async (updated: WorkflowPipeline[], statusKey: string) => {
    setPipelineSaveStatus(previous => ({ ...previous, [statusKey]: 'saving' }));
    const saved = await savePipelinesConfig(updated);
    if (!saved) {
      setPipelineSaveStatus(previous => ({ ...previous, [statusKey]: 'error' }));
      return;
    }
    setPipelineSaveStatus(previous => ({ ...previous, [statusKey]: 'saved' }));
    notify('✓ บันทึกขั้นตอนการอนุมัติเรียบร้อยแล้ว');
  };

  const updatePipelineStep = (pipelineId: string, stepNumber: number, userId: string) => {
    const updated = pipelines.map(p => {
      if (p.id === pipelineId) {
        return {
          ...p,
          steps: p.steps.map(s =>
            s.stepNumber === stepNumber ? { ...s, assignedUserId: userId } : s
          )
        };
      }
      return p;
    });
    void savePipelines(updated, `${pipelineId}:${stepNumber}`);
  };

  const updateRepairWorkerTeam = (userIds: string[]) => {
    const uniqueIds = Array.from(new Set(userIds));
    const updated = pipelines.map(pipeline => pipeline.id !== 'pipe-repair-build'
      ? pipeline
      : {
          ...pipeline,
          steps: pipeline.steps.map(step => step.stepNumber === 3
            ? { ...step, assignedUserId: uniqueIds[0] || '', assignedUserIds: uniqueIds }
            : step),
        });
    void savePipelines(updated, 'pipe-repair-build:3:team');
  };

  const repairRoleSettings = [
    {
      pipelineId: 'pipe-repair-av',
      stepNumber: 2,
      roleKey: 'audiovisual_handler',
      title: 'งานโสตทัศนูปกรณ์และไอที',
      description: 'ผู้รับผิดชอบคนเดียว รับแจ้ง ดำเนินการซ่อม และบันทึกผล',
      accent: 'border-purple-200 bg-purple-50/70',
      icon: '🖥️',
    },
    {
      pipelineId: 'pipe-repair-build',
      stepNumber: 3,
      roleKey: 'building_technician',
      title: 'ผู้ดำเนินการซ่อมอาคารสถานที่',
      description: 'รับงาน บันทึกผลการซ่อม และแนบรูปหลังดำเนินการ',
      accent: 'border-amber-200 bg-amber-50/70',
      icon: '🔧',
    },
  ];

  // -------------------------------------------------------------
  // 2. Fleet Management (จัดการข้อมูลรถยนต์และคนขับ)
  // -------------------------------------------------------------
  const initialVehiclesList: AdminVehicle[] = [
    {
      id: 'v1',
      plateNumber: 'ขค 1456',
      province: 'ระยอง',
      model: 'Toyota Commuter (ดีเซล)',
      type: 'รถตู้โดยสาร 14 ที่นั่ง',
      driverId: 'MMV98',
      driverName: 'นายชาญวุฒน์ ต้องทำกิจ',
      driverPhone: '09-4462-8899',
      status: 'available',
      seats: 14
    },
    {
      id: 'v2',
      plateNumber: 'นข 7555',
      province: 'ระยอง',
      model: 'Hyundai H-1 (ดีเซล VIP)',
      type: 'รถตู้โดยสาร 11 ที่นั่ง',
      driverId: 'MMV99',
      driverName: 'นายนพรุจ ความเพียร',
      driverPhone: '08-7711-2233',
      status: 'available',
      seats: 11
    },
    {
      id: 'v3',
      plateNumber: 'นข 3399',
      province: 'ระยอง',
      model: 'Toyota Commuter (สีเงิน)',
      type: 'รถตู้โดยสารหมุนเวียน 14 ที่นั่ง',
      driverId: 'MMV97',
      driverName: 'นายกิจจา สัญญักิจ (หมุนเวียน)',
      driverPhone: '- ฝ่ายบริหารมอบหมายรายทริป -',
      status: 'available',
      seats: 14
    }
  ];

  const toAdminVehicle = (vehicle: Vehicle): AdminVehicle => ({
    id: vehicle.id,
    plateNumber: vehicle.licensePlate,
    province: vehicle.province || 'ระยอง',
    model: vehicle.model || vehicle.name,
    type: vehicle.type,
    driverId: vehicle.driverId || '',
    driverName: vehicle.driverName,
    driverPhone: vehicle.driverPhone,
    status: vehicle.status,
    seats: vehicle.capacity,
  });
  const vehicles = fleetVehicles.length > 0 ? fleetVehicles.map(toAdminVehicle) : initialVehiclesList;

  const [editingVehicle, setEditingVehicle] = useState<AdminVehicle | null>(null);
  const [showVehicleModal, setShowVehicleModal] = useState(false);

  // -------------------------------------------------------------
  // 3. Meeting Rooms Management (จัดการห้องประชุมและผู้ดูแล)
  // -------------------------------------------------------------
  const [editingRoom, setEditingRoom] = useState<MeetingRoom | null>(null);
  const [showRoomModal, setShowRoomModal] = useState(false);

  // -------------------------------------------------------------
  // 4. School Settings (ข้อมูลโรงเรียน & ภาคเรียน)
  // -------------------------------------------------------------
  const [schoolSettings, setSchoolSettings] = useState<SchoolSettings>({
    name: 'โรงเรียนมกุฎเมืองราชวิทยาลัย',
    org: 'สำนักงานเขตพื้นที่การศึกษามัธยมศึกษาชลบุรี ระยอง',
    year: String(new Date().getFullYear() + 543),
    semester: '1',
    phone: '038-611234',
    email: 'info@mmvschool.ac.th',
    directorName: 'นางสาวมณฑาทิพย์ เสาวคนธ์',
    directorPosition: 'ผู้อำนวยการ ชำนาญการพิเศษ'
  });

  // User Management Edit Modal
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [showUserEditModal, setShowUserEditModal] = useState(false);
  const [isCreatingUser, setIsCreatingUser] = useState(false);
  const [newAccountCredentials, setNewAccountCredentials] = useState<{ name: string; citizenId: string; password: string } | null>(null);


  // Audit logs come only from the authenticated server endpoint. Never seed
  // this table with demo rows because administrators may rely on it as evidence.
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState('');

  // Reset Password Modal
  const [selectedUserForReset, setSelectedUserForReset] = useState<User | null>(null);
  const [showResetModal, setShowResetModal] = useState(false);
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [isResettingPassword, setIsResettingPassword] = useState(false);

  const notify = (msg: string) => {
    setSuccessMessage(msg);
    setTimeout(() => setSuccessMessage(''), 3000);
  };

  const handleSaveVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingVehicle) return;

    const driver = users.find(u => u.id === editingVehicle.driverId);
    const updated = {
      ...editingVehicle,
      // Clearing the driver assignment must also clear the old cached name and phone.
      driverName: driver ? driver.name : '',
      driverPhone: driver ? driver.phone : ''
    };

    const saved = await saveVehicle({
      id: updated.id,
      name: updated.model,
      licensePlate: updated.plateNumber,
      type: updated.type,
      capacity: updated.seats,
      driverId: updated.driverId,
      driverName: updated.driverName,
      driverPhone: updated.driverPhone,
      status: updated.status as Vehicle['status'],
      province: updated.province,
      model: updated.model,
    });
    if (!saved) return;
    setShowVehicleModal(false);
    notify('✓ บันทึกข้อมูลรถยนต์และพนักงานขับรถลงฐานข้อมูลเรียบร้อยแล้ว');
  };

  const handleSaveRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRoom) return;

    void updateRoom(editingRoom.id, editingRoom.name, editingRoom.location || '', String(editingRoom.capacity), editingRoom.image);
    setShowRoomModal(false);
  };

  // Toggle Admin Role
  const handleToggleAdmin = async (u: User) => {
    const isCurrentlyAdmin = u.role === 'admin';
    const updated: User = {
      ...u,
      role: isCurrentlyAdmin ? 'teacher' : 'admin'
    };
    try {
      await adminApi.setRole(u.id, updated.role);
      updateUser(updated);
      notify(`✓ ${isCurrentlyAdmin ? 'ปลดสิทธิ์ผู้ดูแลของ' : 'มอบสิทธิ์ผู้ดูแลระบบ (Admin) ให้'} ${u.name} เรียบร้อยแล้ว`);
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'เปลี่ยนสิทธิ์ไม่สำเร็จ', 'error');
    }
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    if (isCreatingUser && !/^[A-Za-z0-9]{6,20}$/.test(editingUser.citizenId || '')) {
      addToast('กรุณากรอกบัญชีผู้ใช้ภาษาอังกฤษ/ตัวเลข 6–20 ตัว', 'error');
      return;
    }
    try {
      const creatingAccount = isCreatingUser;
      const normalizedUser: User = {
        ...editingUser,
        assignments: (editingUser.assignments || []).filter(item => item.role.trim() || item.duty?.trim() || item.description?.trim())
      };
      const savedUser = await adminApi.updateUser(normalizedUser);
      const confirmedUsers = await adminApi.listUsers();
      const confirmed = confirmedUsers.find(user => user.id === savedUser.id);
      if (!confirmed) throw new ApiError('บันทึกแล้วแต่ไม่พบข้อมูลในฐานข้อมูล users', 500, 'user_not_persisted');
      updateUser(confirmed);
      setShowUserEditModal(false);
      setIsCreatingUser(false);
      if (creatingAccount) {
        setNewAccountCredentials({
          name: confirmed.name,
          citizenId: savedUser.loginCitizenId || editingUser.citizenId || '',
          password: savedUser.temporaryPassword || 'Password@123',
        });
      }
      notify(`✓ บันทึกข้อมูลของ ${editingUser.name} เรียบร้อยแล้ว`);
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'บันทึกข้อมูลผู้ใช้ไม่สำเร็จ', 'error');
    }
  };

  const addUserAssignment = () => {
    if (!editingUser) return;
    const assignment: UserAssignment = {
      group: personnelWorkGroups[0] || '',
      role: '',
      duty: '',
      description: '',
    };
    setEditingUser({ ...editingUser, assignments: [...(editingUser.assignments || []), assignment] });
  };

  const updateUserAssignment = (index: number, field: keyof UserAssignment, value: string) => {
    if (!editingUser) return;
    const assignments = [...(editingUser.assignments || [])];
    assignments[index] = { ...assignments[index], [field]: value };
    setEditingUser({ ...editingUser, assignments });
  };

  const removeUserAssignment = (index: number) => {
    if (!editingUser) return;
    setEditingUser({ ...editingUser, assignments: (editingUser.assignments || []).filter((_, itemIndex) => itemIndex !== index) });
  };

  const inspectSystem = async () => {
    setDiagnosticsLoading(true);
    try {
      const result = await diagnosticsApi.inspect();
      setSystemDiagnostics(result);
      notify(result.ready ? '✓ ฐานข้อมูลและการแจ้งเตือนพร้อมใช้งาน' : 'ตรวจพบรายการที่ต้องแก้ไข กรุณาดูรายละเอียด');
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ตรวจสอบระบบไม่สำเร็จ', 'error');
    } finally {
      setDiagnosticsLoading(false);
    }
  };

  const sendNotificationTest = async () => {
    setDiagnosticsLoading(true);
    try {
      await diagnosticsApi.sendTest();
      notify('✓ บันทึกในเว็บและส่ง Push Notification แบบทันทีแล้ว');
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ส่งการแจ้งเตือนทดสอบไม่สำเร็จ', 'error');
    } finally {
      setDiagnosticsLoading(false);
    }
  };

  const handleDeleteUser = async (u: User) => {
    if (u.id === currentUser.id) {
      addToast('ไม่สามารถลบบัญชีที่กำลังใช้งานได้', 'error');
      return;
    }
    if (!window.confirm(`ยืนยันปิดใช้งานบัญชี ${u.name} (${u.id}) หรือไม่?`)) return;
    try {
      await adminApi.deleteUser(u.id);
      setUsersList(users.filter(item => item.id !== u.id));
      notify(`ปิดใช้งานบัญชี ${u.name} แล้ว`);
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ลบบัญชีไม่สำเร็จ', 'error');
    }
  };

  const handleResetPassword = async () => {
    if (!selectedUserForReset) return;
    setIsResettingPassword(true);
    try {
      const generatedPassword = await adminApi.resetPassword(selectedUserForReset.id);
      updateUser({ ...selectedUserForReset, mustChangePassword: true });
      setTemporaryPassword(generatedPassword);
      notify(`✓ สร้างรหัสผ่านชั่วคราวของ ${selectedUserForReset.name} แล้ว`);
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'รีเซ็ตรหัสผ่านไม่สำเร็จ', 'error');
    } finally {
      setIsResettingPassword(false);
    }
  };

  const handleOpenUsers = async () => {
    setActiveTab('users');
    try {
      setUsersList(await adminApi.listUsers());
    } catch (error) {
      // Non-admin users may open the shell but cannot read the users table.
      // Keep the page quiet instead of showing a confusing permission toast.
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) return;
      addToast(error instanceof ApiError ? error.message : 'โหลดข้อมูลผู้ใช้ไม่สำเร็จ', 'error');
    }
  };

  const loadAuditLogs = React.useCallback(async (announce = false) => {
    setAuditLoading(true);
    setAuditError('');
    try {
      const logs = await adminApi.listAuditLogs();
      setAuditLogs(logs);
      if (announce) {
        setSuccessMessage('✓ โหลดประวัติการใช้งานล่าสุดแล้ว');
        setTimeout(() => setSuccessMessage(''), 3000);
      }
    } catch (error) {
      const message = error instanceof ApiError ? error.message : 'โหลดประวัติการใช้งานไม่สำเร็จ';
      setAuditError(message);
      if (announce) addToast(message, 'error');
    } finally {
      setAuditLoading(false);
    }
  }, [addToast]);

  const handleOpenAuditLogs = () => {
    setActiveTab('logs');
    void loadAuditLogs();
  };

  // Filtered Users
  const filteredUsers = users.filter(u => {
    return (
      u.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (u.citizenId && u.citizenId.includes(searchQuery)) ||
      u.department.toLowerCase().includes(searchQuery.toLowerCase())
    );
  }).sort(comparePersonnelRank);
  useEffect(() => {
    let cancelled = false;
    settingsApi.list().then(settings => {
      const saved = settings.school as Partial<SchoolSettings> | undefined;
      if (!cancelled && saved) setSchoolSettings(current => ({ ...current, ...saved }));
      const savedNotifications = settings.notifications as Partial<NotificationSettings> | undefined;
      if (!cancelled && savedNotifications) {
        setNotificationSettings(current => Object.fromEntries(
          notificationModules.map(({ key }) => [key, { ...current[key], ...(savedNotifications[key] || {}) }])
        ) as NotificationSettings);
      }
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  const handleSaveSchoolSettings = async () => {
    if (schoolSaving) return;
    const previous = academicPeriod;
    const yearChanged = previous.academicYear !== schoolSettings.year.trim();
    const semesterChanged = previous.semester !== schoolSettings.semester;
    setSchoolSaving(true);
    try {
      await settingsApi.save('school', schoolSettings);
      if (currentUser.role === 'admin' && (yearChanged || semesterChanged)) {
        setArchiveReminder({ year: previous.academicYear, semesters: yearChanged ? ['1', '2'] : [previous.semester] });
      }
      await refreshAcademicPeriod();
      notify('✓ บันทึกข้อมูลสถานศึกษาลงฐานข้อมูลเรียบร้อยแล้ว');
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถบันทึกข้อมูลสถานศึกษาได้', 'error');
    } finally {
      setSchoolSaving(false);
    }
  };

  const downloadPreviousSemester = async (year: string, semester: string, reportOnly = false) => {
    if (schoolArchiveProgress) return;
    setArchiveResult(null);
    setSchoolArchiveProgress(reportOnly ? 'กำลังตรวจเอกสารเพื่อจัดทำทะเบียน Excel' : 'กำลังเตรียม ZIP');
    try {
      const { exportDocumentSemester } = await import('../../lib/document-semester-archive');
      const result = await exportDocumentSemester(year, semester, setSchoolArchiveProgress, true, reportOnly);
      setArchiveResult(result);
      if (result.failures || result.unmatched) {
        addToast(`พบเอกสารที่ส่งออกไม่สำเร็จ ${result.failures} รายการ และภาคเรียนไม่ครบ ${result.unmatched} รายการ กรุณาตรวจทะเบียน Excel`, 'error');
      } else {
        notify(reportOnly ? `✓ ทะเบียน Excel พร้อมให้บันทึกแล้ว ${result.count} รายการ` : `✓ ดาวน์โหลด ZIP ภาคเรียน ${semester}/${year} แล้ว ${result.count} รายการ`);
      }
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'ดาวน์โหลดไม่สำเร็จ', 'error');
    } finally {
      setSchoolArchiveProgress('');
    }
  };

  const handleSaveNotificationSettings = async () => {
    setNotificationSaving(true);
    try {
      await settingsApi.save('notifications', notificationSettings);
      notify('✓ บันทึกช่องทางการแจ้งเตือนเรียบร้อยแล้ว');
    } catch (error) {
      addToast(error instanceof ApiError ? error.message : 'ไม่สามารถบันทึกการตั้งค่าการแจ้งเตือนได้', 'error');
    } finally {
      setNotificationSaving(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* 1. Header Toolbar */}
      <div className="sticky top-0 z-30 bg-white rounded-3xl p-5 border border-[#dbe4f0] shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-3 rounded-2xl bg-[#0b1f3a] text-white shadow-md">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg lg:text-xl font-extrabold text-[#0b1f3a] tracking-tight flex items-center gap-2">
              <span>ศูนย์ควบคุมผู้ดูแลระบบ (Admin Console)</span>
              <span className="text-[10px] font-bold bg-blue-50 text-blue-900 px-2 py-0.5 rounded-md border border-blue-200">
                ตั้งค่าระบบได้เอง 100%
              </span>
            </h1>
            <p className="text-xs text-slate-400 font-medium">
              คุณครูสามารถกำหนด เพิ่ม แก้ไข ผู้ดูแลงาน รถยนต์ ห้องประชุม สิทธิ์ และข้อมูลต่างๆ ได้ด้วยตนเอง
            </p>
          </div>
        </div>

        {successMessage && (
          <div className="px-4 py-2 rounded-2xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold flex items-center gap-2 shadow-2xs animate-in fade-in duration-200">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMessage}</span>
          </div>
        )}
      </div>

      {/* 2. Content Layout (Vertical tabs sidebar + Content area) */}
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* Left Sidebar Columns: Tabs */}
        <div className="w-full lg:w-72 shrink-0 flex flex-row lg:flex-col gap-1.5 overflow-x-auto lg:overflow-x-visible pb-2 lg:pb-0 scrollbar-none lg:h-[fit-content] lg:sticky lg:top-4 bg-slate-50 p-2 lg:p-0 rounded-2xl border lg:border-0 border-slate-200">
          <button
            onClick={() => setActiveTab('workflows')}
            className={`w-full text-left px-4 py-3 rounded-2xl text-xs font-bold transition-all flex items-center gap-2.5 cursor-pointer border ${
              activeTab === 'workflows'
                ? 'bg-[#0b1f3a] text-white shadow-md border-[#0b1f3a]'
                : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200 shadow-2xs'
            }`}
          >
            <ClipboardList className="w-4 h-4 shrink-0" />
            <span className="truncate">1. กำหนดผู้ดูแล &amp; ผู้ตรวจสอบงาน</span>
          </button>

          <button
            onClick={() => setActiveTab('fleet')}
            className={`w-full text-left px-4 py-3 rounded-2xl text-xs font-bold transition-all flex items-center gap-2.5 cursor-pointer border ${
              activeTab === 'fleet'
                ? 'bg-[#0b1f3a] text-white shadow-md border-[#0b1f3a]'
                : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200 shadow-2xs'
            }`}
          >
            <Car className="w-4 h-4 shrink-0" />
            <span className="truncate">2. ข้อมูลรถยนต์ &amp; คนขับ ({vehicles.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('rooms')}
            className={`w-full text-left px-4 py-3 rounded-2xl text-xs font-bold transition-all flex items-center gap-2.5 cursor-pointer border ${
              activeTab === 'rooms'
                ? 'bg-[#0b1f3a] text-white shadow-md border-[#0b1f3a]'
                : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200 shadow-2xs'
            }`}
          >
            <Building className="w-4 h-4 shrink-0" />
            <span className="truncate">3. ข้อมูลห้องประชุม &amp; ผู้ดูแล ({rooms.length})</span>
          </button>

          <button
            onClick={() => void handleOpenUsers()}
            className={`w-full text-left px-4 py-3 rounded-2xl text-xs font-bold transition-all flex items-center gap-2.5 cursor-pointer border ${
              activeTab === 'users'
                ? 'bg-[#0b1f3a] text-white shadow-md border-[#0b1f3a]'
                : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200 shadow-2xs'
            }`}
          >
            <Users className="w-4 h-4 shrink-0" />
            <span className="truncate">4. บัญชีผู้ใช้ &amp; รีเซ็ตรหัส ({users.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('school')}
            className={`w-full text-left px-4 py-3 rounded-2xl text-xs font-bold transition-all flex items-center gap-2.5 cursor-pointer border ${
              activeTab === 'school'
                ? 'bg-[#0b1f3a] text-white shadow-md border-[#0b1f3a]'
                : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200 shadow-2xs'
            }`}
          >
            <Settings className="w-4 h-4 shrink-0" />
            <span className="truncate">5. ข้อมูลโรงเรียน &amp; ภาคเรียน</span>
          </button>

          <button
            onClick={() => setActiveTab('backup')}
            className={`w-full text-left px-4 py-3 rounded-2xl text-xs font-bold transition-all flex items-center gap-2.5 cursor-pointer border ${
              activeTab === 'backup'
                ? 'bg-[#0b1f3a] text-white shadow-md border-[#0b1f3a]'
                : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200 shadow-2xs'
            }`}
          >
            <Database className="w-4 h-4 shrink-0" />
            <span className="truncate">6. ฐานข้อมูล &amp; สำรองไฟล์</span>
          </button>

          <button
            onClick={handleOpenAuditLogs}
            className={`w-full text-left px-4 py-3 rounded-2xl text-xs font-bold transition-all flex items-center gap-2.5 cursor-pointer border ${
              activeTab === 'logs'
                ? 'bg-[#0b1f3a] text-white shadow-md border-[#0b1f3a]'
                : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200 shadow-2xs'
            }`}
          >
            <Layers className="w-4 h-4 shrink-0 text-blue-800" />
            <span className="truncate">7. บันทึกประวัติการใช้งาน ({auditLogs.length})</span>
          </button>
          <button type="button" onClick={() => setActiveTab('line')}
            className={`w-full text-left px-4 py-3 rounded-2xl text-xs font-bold transition-all flex items-center gap-2.5 border ${activeTab === 'line' ? 'bg-[#0b1f3a] text-white border-[#0b1f3a]' : 'bg-white text-slate-700 border-slate-200'}`}>
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="truncate">8. ตรวจสอบการส่ง LINE</span>
          </button>
          <button type="button" onClick={() => setActiveTab('notifications')}
            className={`w-full text-left px-4 py-3 rounded-2xl text-xs font-bold transition-all flex items-center gap-2.5 border ${activeTab === 'notifications' ? 'bg-[#0b1f3a] text-white border-[#0b1f3a]' : 'bg-white text-slate-700 border-slate-200'}`}>
            <Bell className="w-4 h-4 shrink-0" />
            <span className="truncate">9. ตั้งค่าการแจ้งเตือน</span>
          </button>
        </div>

        {/* Right Content Area */}
        <div className="flex-1 min-w-0 w-full space-y-6">
      {activeTab === 'line' && <LineDeliveryPanel />}

      {activeTab === 'notifications' && (
        <div className="bg-white rounded-3xl p-6 border border-[#dbe4f0] shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-extrabold text-[#0b1f3a] flex items-center gap-2">
                <Bell className="w-5 h-5 text-blue-700" /> ตั้งค่าการแจ้งเตือนแต่ละระบบ
              </h2>
              <p className="text-xs text-slate-400 mt-1">เลือกว่าจะให้ระบบนั้นส่งผ่าน LINE OA และ/หรือ Push Notification โดยไม่เปลี่ยนข้อมูลเดิม</p>
            </div>
            <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-3 py-1">ค่าเดิมเปิดใช้งานอยู่</span>
          </div>

          <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 overflow-hidden">
            {notificationModules.map(module => {
              const value = notificationSettings[module.key] || { line: true, push: true };
              return (
                <div key={module.key} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-4 hover:bg-slate-50">
                  <span className="text-sm font-bold text-slate-800">{module.label}</span>
                  <div className="flex items-center gap-4 text-xs font-bold text-slate-600">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={value.line} onChange={event => setNotificationSettings(current => ({ ...current, [module.key]: { ...value, line: event.target.checked } }))} className="h-4 w-4 accent-[#06c755]" />
                      <span>LINE OA</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={value.push} onChange={event => setNotificationSettings(current => ({ ...current, [module.key]: { ...value, push: event.target.checked } }))} className="h-4 w-4 accent-blue-600" />
                      <span>Push Notification</span>
                    </label>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-2 flex justify-end">
            <button type="button" onClick={() => void handleSaveNotificationSettings()} disabled={notificationSaving} className="px-6 py-2.5 rounded-xl bg-[#0b1f3a] text-white font-extrabold text-xs shadow-md hover:bg-[#153e70] disabled:opacity-60 flex items-center gap-2">
              <Save className="w-4 h-4" /> {notificationSaving ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่า'}
            </button>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 1: WORKFLOWS & ROLE ASSIGNMENTS                           */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'workflows' && (
        <div className="space-y-5">
          <div className="bg-white rounded-3xl p-6 border border-[#dbe4f0] shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-base font-extrabold text-[#0b1f3a]">
                  กำหนดขั้นตอนการอนุมัติแต่ละระบบงาน (Approval Workflow)
                </h2>
                <p className="text-xs text-slate-400">
                  เลือกชื่อผู้รับผิดชอบแต่ละขั้นตอน ระบบจะนำชื่อไปใช้ในเวิร์กโฟลว์และเอกสารราชการอัตโนมัติ
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-3xl border-2 border-rose-200 bg-white shadow-xs overflow-hidden">
            <div className="flex flex-col gap-2 bg-rose-50 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-extrabold text-rose-950">
                  <Wrench className="h-4 w-4" /> ตั้งค่าผู้รับผิดชอบระบบแจ้งซ่อม
                </h3>
                <p className="mt-1 text-xs text-rose-800/70">
                  ค่าที่เลือกในส่วนนี้บันทึกลงฐานข้อมูลและใช้กับการแจ้งเตือน สิทธิ์เปิดงาน และการมอบหมายงานทันที
                </p>
              </div>
              <span className="w-fit rounded-full border border-rose-200 bg-white px-3 py-1 text-[11px] font-bold text-rose-700">
                ตั้งค่าได้เฉพาะผู้ดูแลระบบ
              </span>
            </div>

            <div className="grid gap-4 p-6 lg:grid-cols-3">
              {repairRoleSettings.map((role) => {
                const statusKey = `${role.pipelineId}:${role.stepNumber}`;
                const selectedId = pipelines
                  .find(pipeline => pipeline.id === role.pipelineId)
                  ?.steps.find(step => step.stepNumber === role.stepNumber)
                  ?.assignedUserId || '';
                const selectedUser = users.find(user => user.id === selectedId);
                const configuredTeamIds = role.roleKey === 'building_technician'
                  ? (pipelines.find(pipeline => pipeline.id === role.pipelineId)
                    ?.steps.find(step => step.stepNumber === role.stepNumber)
                    ?.assignedUserIds || (selectedId ? [selectedId] : []))
                  : [];
                const saveStatus = pipelineSaveStatus[statusKey];

                return (
                  <div key={statusKey} className={`rounded-2xl border p-4 ${role.accent}`}>
                    <div className="mb-3 flex items-start gap-2">
                      <span className="text-xl" aria-hidden="true">{role.icon}</span>
                      <div>
                        <div className="text-sm font-extrabold text-slate-900">{role.title}</div>
                        <div className="mt-0.5 text-[11px] leading-relaxed text-slate-600">{role.description}</div>
                      </div>
                    </div>

                    {role.roleKey === 'building_technician' ? (
                      <div className="space-y-3">
                        <p className="text-xs font-bold text-slate-700">เพิ่มผู้ดำเนินงานได้มากกว่า 1 คน</p>
                        <div className="flex flex-wrap gap-1.5 rounded-xl border border-amber-200 bg-white p-3">
                          {configuredTeamIds.length === 0 ? (
                            <span className="text-xs italic text-slate-400">ยังไม่มีผู้ดำเนินงาน</span>
                          ) : configuredTeamIds.map(id => {
                            const worker = users.find(user => user.id === id);
                            if (!worker) return null;
                            return (
                              <span key={id} className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-extrabold text-amber-950">
                                {worker.name}
                                <button
                                  type="button"
                                  aria-label={`ลบ ${worker.name} ออกจากทีม`}
                                  onClick={() => {
                                    if (configuredTeamIds.length === 1) {
                                      alert('ต้องกำหนดผู้ดำเนินงานอย่างน้อย 1 คน');
                                      return;
                                    }
                                    updateRepairWorkerTeam(configuredTeamIds.filter(teamId => teamId !== id));
                                  }}
                                  className="flex h-4 w-4 cursor-pointer items-center justify-center rounded-full bg-amber-200 text-[10px] font-bold text-amber-800 hover:bg-amber-300"
                                >✕</button>
                              </span>
                            );
                          })}
                        </div>
                        <SearchableTeacherSelect
                          users={users.filter(user => user.status !== 'inactive')}
                          value=""
                          placeholder="พิมพ์ชื่อเพื่อเพิ่มผู้ดำเนินงาน..."
                          onChange={(id) => {
                            if (!id) return;
                            if (configuredTeamIds.includes(id)) {
                              alert('บุคลากรท่านนี้อยู่ในทีมผู้ดำเนินงานแล้ว');
                              return;
                            }
                            updateRepairWorkerTeam([...configuredTeamIds, id]);
                          }}
                        />
                        <p className="text-[11px] font-semibold text-amber-800">หัวหน้างานจะมอบหมายได้เฉพาะรายชื่อทีมนี้ และคนใดคนหนึ่งที่ได้รับมอบหมายปิดงานได้</p>
                      </div>
                    ) : (
                      <SearchableTeacherSelect
                        users={users}
                        value={selectedId}
                        onChange={(id) => updatePipelineStep(role.pipelineId, role.stepNumber, id)}
                        placeholder="พิมพ์ชื่อผู้รับผิดชอบ..."
                      />
                    )}

                    <div className="mt-2 min-h-8 text-[11px]">
                      {role.roleKey === 'building_technician' ? (
                        configuredTeamIds.length > 0
                          ? <div className="font-semibold text-slate-700">ทีมงานที่กำหนด: <strong className="text-slate-950">{configuredTeamIds.map(id => users.find(user => user.id === id)?.name || id).join(', ')}</strong></div>
                          : <div className="font-bold text-red-700">ยังไม่ได้กำหนดผู้ดำเนินงาน</div>
                      ) : selectedUser ? (
                        <div className="font-semibold text-slate-700">
                          ใช้งานอยู่: <strong className="text-slate-950">{selectedUser.name}</strong>
                        </div>
                      ) : (
                        <div className="font-bold text-red-700">ยังไม่ได้กำหนดผู้รับผิดชอบ</div>
                      )}
                      {saveStatus === 'saving' && <div className="mt-1 text-amber-700">กำลังบันทึกลงฐานข้อมูล...</div>}
                      {saveStatus === 'saved' && <div className="mt-1 text-emerald-700">✓ บันทึกและเริ่มใช้งานแล้ว</div>}
                      {saveStatus === 'error' && <div className="mt-1 text-red-700">บันทึกไม่สำเร็จ กรุณาเลือกใหม่</div>}
                    </div>
                    <div className="mt-2 border-t border-slate-200/70 pt-2 font-mono text-[10px] text-slate-500">
                      SQL role_key: {role.roleKey}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="border-t border-rose-100 bg-slate-50 px-6 py-3 text-[11px] text-slate-600">
              ระบบตรวจสอบว่าบัญชีที่เลือกยังเปิดใช้งานอยู่ก่อนบันทึก หากบัญชีถูกระงับ ระบบจะแจ้งให้ผู้ดูแลเลือกใหม่และจะไม่ส่งข้อมูลให้บุคคลอื่นแทน
              <span className="ml-2 font-semibold text-slate-800">แก้ผ่าน phpMyAdmin ได้ที่ตาราง repair_assignments คอลัมน์ user_id</span>
            </div>
          </div>

          {pipelines.map((pipeline) => {
            const colorMap: Record<string, string> = {
              emerald: 'from-emerald-50 to-white border-emerald-200',
              blue: 'from-blue-50 to-white border-blue-200',
              indigo: 'from-indigo-50 to-white border-indigo-200',
              purple: 'from-purple-50 to-white border-purple-200',
              teal: 'from-teal-50 to-white border-teal-200',
              amber: 'from-amber-50 to-white border-amber-200'
            };
            const headerColorMap: Record<string, string> = {
              emerald: 'bg-emerald-800',
              blue: 'bg-[#0b1f3a]',
              indigo: 'bg-indigo-800',
              purple: 'bg-purple-800',
              teal: 'bg-teal-800',
              amber: 'bg-amber-700'
            };

            const visibleSteps = pipeline.id === 'pipe-repair-build'
              ? pipeline.steps.filter(step => step.stepNumber !== 2)
              : pipeline.steps;

            return (
              <div
                key={pipeline.id}
                className={`rounded-3xl border bg-gradient-to-br ${colorMap[pipeline.color] || colorMap.blue} shadow-xs overflow-hidden`}
              >
                {/* Header */}
                <div className={`px-6 py-4 ${headerColorMap[pipeline.color] || headerColorMap.blue} text-white flex items-center gap-3`}>
                  <span className="text-2xl">{pipeline.icon}</span>
                  <div>
                    <h3 className="font-extrabold text-sm">{pipeline.systemName}</h3>
                    <p className="text-[11px] text-white/70">{visibleSteps.length} ขั้นตอน</p>
                  </div>
                </div>

                {/* Pipeline Steps */}
                <div className="p-6">
                  <div className="flex flex-col gap-0">
                    {visibleSteps.map((step, idx) => {
                      const assignedUser = users.find(u => u.id === step.assignedUserId);
                      const saveStatus = pipelineSaveStatus[`${pipeline.id}:${step.stepNumber}`];
                      const removableAccess = ['pipe-document-review', 'pipe-leave-summary', 'pipe-duty-report', 'pipe-room-report'].includes(pipeline.id);
                      const isAutoStep = (step.stepNumber === 1 && pipeline.id !== 'pipe-substitute' && pipeline.id !== 'pipe-leave-foreign' && !removableAccess) ||
                        (pipeline.id === 'pipe-substitute' && step.stepNumber === 2) ||
                        (pipeline.id === 'pipe-vehicle' && step.stepNumber === 4) ||
                        ((pipeline.id === 'pipe-repair' || pipeline.id === 'pipe-repair-av') && step.stepNumber === 3) ||
                        (pipeline.id === 'pipe-room' && step.stepNumber === 4);

                      return (
                        <div key={step.stepNumber}>
                          <div className="flex items-start gap-4">
                            {/* Step Number Circle & Line */}
                            <div className="flex flex-col items-center shrink-0">
                              <div className={`w-10 h-10 rounded-full flex items-center justify-center font-extrabold text-sm shadow-md ${
                                isAutoStep
                                  ? 'bg-slate-200 text-slate-600'
                                  : 'bg-[#0b1f3a] text-white'
                              }`}>
                                {step.stepNumber}
                              </div>
                              {idx < visibleSteps.length - 1 && (
                                <div className="w-0.5 h-8 bg-slate-300 my-1"></div>
                              )}
                            </div>

                            {/* Step Content */}
                            <div className="flex-1 pb-3">
                              <div className="text-base font-extrabold text-slate-800 mb-0.5">
                                {step.stepName}
                              </div>
                              <div className="text-sm text-slate-500 mb-2">
                                {step.description}
                              </div>

                              {isAutoStep ? (
                                <div className="text-xs text-slate-500 italic bg-slate-100 px-3 py-1.5 rounded-lg inline-block">
                                  {step.stepNumber === 1 ? '← ผู้ยื่นคำขอ (ดำเนินการอัตโนมัติ)' : '← ส่งการแจ้งเตือนอัตโนมัติ'}
                                </div>
                              ) : pipeline.id === 'pipe-room' && step.stepNumber === 3 ? (
                                <div className="space-y-4 mt-1 max-w-md">
                                  {rooms.map(room => {
                                    const managerIds = room.managerIds || (room.managerId ? [room.managerId] : []);
                                    return (
                                      <div key={room.id} className="p-4 bg-white border border-slate-200/80 rounded-2xl shadow-2xs space-y-2">
                                        <div className="text-xs font-bold text-slate-700">
                                          🏢 ผู้ดูแล {room.name}:
                                        </div>
                                        
                                        {/* List of currently assigned managers as badges */}
                                        <div className="flex flex-wrap gap-1.5">
                                          {managerIds.length === 0 ? (
                                            <span className="text-xs text-slate-400 italic">ยังไม่มีผู้ดูแลสำหรับห้องนี้</span>
                                          ) : (
                                            managerIds.map((mId: string) => {
                                              const u = users.find(user => user.id === mId);
                                              if (!u) return null;
                                              return (
                                                <span key={mId} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-50 text-purple-950 text-xs font-extrabold border border-purple-200">
                                                  <span>{u.name}</span>
                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      const nextIds = managerIds.filter((id: string) => id !== mId);
                                                      void updateRoomManager(room.id, nextIds);
                                                    }}
                                                    className="w-4 h-4 rounded-full bg-purple-200 hover:bg-purple-300 text-purple-800 flex items-center justify-center font-bold text-[10px] cursor-pointer"
                                                  >
                                                    ✕
                                                  </button>
                                                </span>
                                              );
                                            })
                                          )}
                                        </div>

                                        {/* Dropdown to add a manager */}
                                        <SearchableTeacherSelect
                                          users={users}
                                          value=""
                                          placeholder="พิมพ์ชื่อเพื่อเพิ่มผู้ดูแล..."
                                          onChange={(val) => {
                                            if (!val) return;
                                            if (managerIds.includes(val)) {
                                              alert('คุณครูท่านนี้ได้รับแต่งตั้งเป็นผู้ดูแลห้องนี้อยู่แล้ว');
                                              return;
                                            }
                                            void updateRoomManager(room.id, [...managerIds, val]);
                                          }}
                                        />
                                      </div>
                                    );
                                  })}
                                </div>
                              ) : (
                                <div className="w-full max-w-md">
                                  <SearchableTeacherSelect users={users} value={step.assignedUserId} onChange={(id) => updatePipelineStep(pipeline.id, step.stepNumber, id)} clearOnType={!removableAccess} placeholder="พิมพ์ชื่อผู้รับผิดชอบ..." />
                                  {removableAccess && step.assignedUserId && (
                                    <button type="button" disabled={saveStatus === 'saving'} onClick={() => updatePipelineStep(pipeline.id, step.stepNumber, '')} className="mt-2 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-bold text-rose-700 disabled:opacity-50" aria-label={`ลบสิทธิ์ ${assignedUser?.name || ''}`}>
                                      {pipeline.id === 'pipe-document-review' ? 'ลบสิทธิ์ผู้ตรวจสอบ' : 'ลบสิทธิ์ดูรายงาน'}
                                    </button>
                                  )}
                                </div>
                              )}

                              {!isAutoStep && pipeline.id !== 'pipe-room' && (assignedUser || (removableAccess && saveStatus)) && (
                                <div className="mt-1.5 space-y-1 text-xs font-medium">
                                  {assignedUser && <div className="text-slate-500">
                                    ✓ ผู้รับผิดชอบปัจจุบัน: <strong className="text-blue-900 font-bold">{assignedUser.name}</strong> ({assignedUser.position})
                                  </div>}
                                  {saveStatus === 'saving' && (
                                    <div className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-amber-700 border border-amber-200">
                                      <RefreshCw size={12} className="animate-spin" /> กำลังบันทึกลงฐานข้อมูล...
                                    </div>
                                  )}
                                  {saveStatus === 'saved' && (
                                    <div className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 text-emerald-700 border border-emerald-200">
                                      <CheckCircle2 size={12} /> บันทึกลงฐานข้อมูลเรียบร้อยแล้ว
                                    </div>
                                  )}
                                  {saveStatus === 'error' && (
                                    <div className="inline-flex items-center gap-1.5 rounded-lg bg-red-50 px-2.5 py-1 text-red-700 border border-red-200">
                                      <AlertCircle size={12} /> บันทึกไม่สำเร็จ กรุณาเลือกใหม่อีกครั้ง
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 2: FLEET & DRIVERS                                        */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'fleet' && (
        <div className="bg-white rounded-3xl p-6 border border-[#dbe4f0] shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-extrabold text-[#0b1f3a] flex items-center gap-2">
                <span>จัดการข้อมูลยานพาหนะโรงเรียน &amp; พนักงานขับรถประจำคัน</span>
              </h2>
              <p className="text-xs text-slate-400">
                เพิ่ม แก้ไข ป้ายทะเบียน ยี่ห้อรถ จำนวนที่นั่ง และกำหนดคนขับประจำรถ
              </p>
            </div>

            <button
              onClick={() => {
                setEditingVehicle({
                  id: `v-${Date.now()}`,
                  plateNumber: '',
                  province: 'ระยอง',
                  model: 'Toyota Commuter',
                  type: 'รถตู้โดยสาร',
                  driverId: '',
                  driverName: '',
                  driverPhone: '',
                  status: 'available',
                  seats: 14
                });
                setShowVehicleModal(true);
              }}
              className="px-4 py-2 rounded-xl bg-[#0b1f3a] hover:bg-[#153e70] text-white text-xs font-extrabold flex items-center gap-2 shadow-md shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>+ เพิ่มรถยนต์คันใหม่</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {vehicles.map((v) => (
              <div
                key={v.id}
                className="p-5 rounded-3xl bg-gradient-to-br from-blue-50/50 to-slate-50 border border-slate-200 space-y-3 relative group"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-[#0b1f3a] text-white flex items-center justify-center font-bold">
                      <Car className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-extrabold text-slate-900 text-sm font-mono">
                        {v.plateNumber} {v.province}
                      </h3>
                      <p className="text-[11px] text-blue-900 font-semibold">{v.model}</p>
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      setEditingVehicle(v);
                      setShowVehicleModal(true);
                    }}
                    className="p-2 rounded-xl bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 text-xs font-bold cursor-pointer"
                    title="แก้ไขข้อมูลรถ"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-1.5 text-xs pt-2 border-t border-slate-200/60">
                  <div className="flex items-center justify-between text-slate-600">
                    <span className="text-[11px]">ประเภท / ที่นั่ง:</span>
                    <strong className="text-slate-800">{v.type} ({v.seats} ที่นั่ง)</strong>
                  </div>
                  <div className="flex items-center justify-between text-slate-600">
                    <span className="text-[11px]">พนักงานขับรถ:</span>
                    <strong className={v.driverName ? 'text-blue-900' : 'text-amber-700'}>
                      {v.driverName || 'ยังไม่มีคนขับ · รอมอบหมาย'}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between text-slate-600">
                    <span className="text-[11px]">เบอร์ติดต่อ:</span>
                    <span className="text-slate-700 font-mono text-[11px]">{v.driverPhone || '-'}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 3: MEETING ROOMS                                          */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'rooms' && (
        <div className="bg-white rounded-3xl p-6 border border-[#dbe4f0] shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-extrabold text-[#0b1f3a] flex items-center gap-2">
                <span>จัดการข้อมูลห้องประชุม &amp; ผู้รับผิดชอบดูแลห้อง</span>
              </h2>
              <p className="text-xs text-slate-400">
                กำหนดชื่อห้องประชุม อาคารที่ตั้ง ความจุ และครูผู้ถือกุญแจ/ดูแลอุปกรณ์ประจำห้อง
              </p>
            </div>

            <button
              onClick={() => {
                setEditingRoom({
                  id: `room-${Date.now()}`,
                  name: '',
                  capacity: '30 - 50 ท่าน',
                  location: 'อาคาร 1',
                  facilities: ['โปรเจกเตอร์', 'ระบบเสียง', 'ไมโครโฟน']
                } as MeetingRoom);
                setShowRoomModal(true);
              }}
              className="px-4 py-2 rounded-xl bg-[#0b1f3a] hover:bg-[#153e70] text-white text-xs font-extrabold flex items-center gap-2 shadow-md shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>+ เพิ่มห้องประชุมใหม่</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {rooms.map((r) => (
              <div
                key={r.id}
                className="p-5 rounded-3xl bg-slate-50 border border-slate-200 space-y-3 relative group"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-purple-900 text-white flex items-center justify-center font-bold">
                      <Building className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-extrabold text-slate-900 text-sm">{r.name}</h3>
                      <p className="text-[11px] text-purple-900 font-semibold">{r.location}</p>
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      setEditingRoom(r);
                      setShowRoomModal(true);
                    }}
                    className="p-2 rounded-xl bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 text-xs font-bold cursor-pointer"
                    title="แก้ไขข้อมูลห้อง"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-2 text-xs pt-2 border-t border-slate-200">
                  <div className="flex items-center justify-between text-slate-600">
                    <span className="text-[11px] font-medium">ความจุ:</span>
                    <strong className="text-slate-800 font-bold">{r.capacity} คน</strong>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[11px] text-slate-500 block font-medium">ผู้ดูแลห้อง:</span>
                    <div className="flex flex-wrap gap-1">
                      {r.managerName && r.managerName !== 'ยังไม่กำหนด' ? (
                        r.managerName.split(',').map((name, idx) => (
                          <span key={idx} className="inline-flex items-center px-2 py-0.5 rounded-lg bg-blue-50/80 text-blue-900 border border-blue-200/60 text-[10px] font-bold">
                            {name.trim()}
                          </span>
                        ))
                      ) : (
                        <span className="text-slate-400 italic text-[11px]">ยังไม่กำหนด</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 4: USERS & PASSWORDS                                      */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'users' && (
        <div className="bg-white rounded-3xl p-6 border border-[#dbe4f0] shadow-xs space-y-4">
          <div className="rounded-2xl bg-linear-to-r from-[#0b1f3a] to-[#173a66] p-4 text-white sm:p-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="mb-1 flex items-center gap-2 text-[10px] font-bold text-blue-200"><Users className="h-4 w-4" /> PERSONNEL ACCOUNTS</div>
              <h2 className="text-base font-extrabold text-white">
                จัดการบัญชีบุคลากร ({filteredUsers.length} ท่าน)
              </h2>
              <p className="text-xs text-blue-100/80">
                ค้นหา แก้ไขรูปและข้อมูล กำหนดสิทธิ์ Admin หรือสร้างรหัสผ่านชั่วคราวได้จากหน้าเดียว
              </p>
            </div>
            <button
              type="button"
            onClick={() => {
                const nextNumber = users.reduce((max, user) => Math.max(max, Number(user.id.match(/\d+/)?.[0] || 0)), 0) + 1;
                setIsCreatingUser(true);
                setEditingUser({ id: `MMV${String(nextNumber).padStart(2, '0')}`, name: '', position: '', department: '', role: 'teacher', avatar: 'ม', email: '', phone: '', organization: 'โรงเรียนมกุฎเมืองราชวิทยาลัย', leaveQuota: { sick: 0, personal: 0 }, leaveUsed: { sick: 0, personal: 0 }, leaveCount: { sick: 0, personal: 0 } });
                setShowUserEditModal(true);
              }}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-xs font-extrabold text-[#0b1f3a] shadow-md transition hover:bg-blue-50 sm:w-auto"
            ><Plus className="w-4 h-4" /> เพิ่มบัญชีบุคลากร</button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3"><div className="text-[10px] font-bold text-slate-400">บัญชีทั้งหมด</div><div className="mt-1 text-xl font-black text-[#0b1f3a]">{users.length}</div></div>
            <div className="rounded-2xl border border-blue-100 bg-blue-50/50 p-3"><div className="text-[10px] font-bold text-blue-500">ผลการค้นหา</div><div className="mt-1 text-xl font-black text-blue-700">{filteredUsers.length}</div></div>
            <div className="rounded-2xl border border-amber-100 bg-amber-50/50 p-3"><div className="text-[10px] font-bold text-amber-600">ผู้ดูแลระบบ</div><div className="mt-1 text-xl font-black text-amber-700">{users.filter(u => u.role === 'admin' || u.role === 'director' || u.role.startsWith('deputy')).length}</div></div>
            <div className="rounded-2xl border border-emerald-100 bg-emerald-50/50 p-3"><div className="text-[10px] font-bold text-emerald-600">ตั้งรหัสแล้ว</div><div className="mt-1 text-xl font-black text-emerald-700">{users.filter(u => u.mustChangePassword === false).length}</div></div>
          </div>

          <div className="relative">
            <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input type="text" placeholder="ค้นหาชื่อ รหัสบุคลากร เลขบัญชี หรืองาน/แผนก..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-3 pl-11 pr-4 text-sm font-medium outline-hidden transition focus:border-blue-400 focus:bg-white focus:ring-4 focus:ring-blue-50" />
          </div>

          <div className="max-h-[calc(100vh-260px)] min-h-[320px] overflow-auto scrollbar-thin rounded-2xl border border-slate-100">
            <table className="w-full min-w-[760px] table-fixed text-left text-xs border-collapse">
              <thead className="sticky top-0 z-20 bg-white shadow-[0_1px_0_0_#e2e8f0]">
                <tr className="text-slate-400 font-bold uppercase text-[10px]">
                  <th className="w-[7%] py-3 px-2 align-middle text-left whitespace-nowrap">รหัส</th>
                  <th className="w-[20%] py-3 px-2 align-middle text-left whitespace-nowrap">รูปและชื่อ-นามสกุล</th>
                  <th className="w-[23%] py-3 px-2 align-middle text-left whitespace-nowrap">ตำแหน่ง &amp; ฝ่ายงาน</th>
                  <th className="w-[15%] py-3 px-2 align-middle text-center whitespace-nowrap">สิทธิ์ผู้ใช้งาน</th>
                  <th className="w-[18%] py-3 px-3 align-middle text-center whitespace-nowrap">สถานะรหัสผ่าน</th>
                  <th className="w-[17%] py-3 pl-3 pr-2 align-middle text-right whitespace-nowrap border-l border-slate-100">การจัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((u) => {
                  const isAdmin = u.role === 'admin' || u.role === 'director' || u.role.startsWith('deputy');
                  const isMustChange = u.mustChangePassword !== false;

                  return (
                    <tr key={u.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-2 align-middle font-mono font-bold text-blue-900 whitespace-nowrap">{u.id}</td>
                      <td className="py-3 px-2 align-middle">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-linear-to-br from-blue-100 to-indigo-100 ring-1 ring-slate-200">
                            {u.photoUrl ? <Image src={u.photoUrl} alt={`รูปประจำตัว ${u.name}`} width={40} height={40} unoptimized className="h-full w-full object-cover" /> : <div className="flex h-full w-full items-center justify-center text-sm font-black text-blue-800">{u.avatar || u.name.charAt(0)}</div>}
                          </div>
                          <div className="min-w-0">
                            <div className="truncate font-bold leading-snug text-slate-800">{u.name}</div>
                            <div className="truncate text-[10px] font-medium text-slate-400">{u.phone || 'ยังไม่ระบุเบอร์โทร'}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-2 align-middle">
                        <div className="font-semibold text-slate-700 leading-snug">{u.position}</div>
                        <div className="text-[10px] text-slate-400 font-medium leading-snug">{u.department}</div>
                      </td>
                      <td className="py-3 px-3 align-middle text-center whitespace-nowrap">
                        <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                          isAdmin ? 'bg-amber-50 text-amber-900 border border-amber-200' : 'bg-slate-100 text-slate-700'
                        }`}>
                          {isAdmin ? '🛡️ ผู้ดูแล (Admin)' : 'ครูผู้สอน/บุคลากร'}
                        </span>
                      </td>
                      <td className="py-3 px-2 align-middle text-center whitespace-nowrap">
                        <span className={`px-2 py-1 rounded-md text-[10px] font-extrabold ${
                          isMustChange ? 'bg-amber-50 text-amber-700 border border-amber-200/50' : 'bg-emerald-50 text-emerald-800 border border-emerald-200/50'
                        }`}>
                          {isMustChange ? 'รอเปลี่ยนรหัสผ่าน' : '✓ ตั้งรหัสส่วนตัวแล้ว'}
                        </span>
                      </td>
                      <td className="py-3 pl-3 pr-2 align-middle text-right whitespace-nowrap border-l border-slate-100">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => handleToggleAdmin(u)}
                            className={`p-1.5 rounded-lg transition-all flex items-center justify-center cursor-pointer border ${
                              isAdmin
                                ? 'bg-amber-100 hover:bg-amber-200 text-amber-900 border-amber-300'
                                : 'bg-slate-100 hover:bg-blue-50 hover:text-blue-900 hover:border-blue-300 text-slate-600 border-slate-200'
                            }`}
                            title={isAdmin ? "คลิกเพื่อปลดสิทธิ์ Admin" : "คลิกเพื่อมอบสิทธิ์ผู้ดูแลระบบ (Admin)"}
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                          </button>

                          <button
                            onClick={() => {
                              setIsCreatingUser(false);
                              setEditingUser(u);
                              setShowUserEditModal(true);
                            }}
                            className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
                            title="แก้ไขข้อมูลครู"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>

                          <button
                            onClick={() => {
                              setSelectedUserForReset(u);
                              setTemporaryPassword('');
                              setShowResetModal(true);
                            }}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-600 transition-all cursor-pointer border border-slate-200 hover:border-rose-200 flex items-center justify-center"
                            title="รีเซ็ตรหัสผ่าน"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => void handleDeleteUser(u)}
                            disabled={u.id === currentUser.id}
                            className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 disabled:opacity-30 disabled:cursor-not-allowed"
                            title="ปิดใช้งานบัญชี"
                          ><Trash2 className="w-3.5 h-3.5" /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 5: SCHOOL SETTINGS                                        */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'school' && (
        <div className="bg-white rounded-3xl p-6 border border-[#dbe4f0] shadow-xs space-y-6">
          <div>
            <h2 className="text-base font-extrabold text-[#0b1f3a]">
              ข้อมูลสถานศึกษา &amp; ภาคเรียนปัจจุบัน
            </h2>
            <p className="text-xs text-slate-400">
              เมื่อเปลี่ยนปีหรือภาคเรียน รายการใหม่และสถิติทุกระบบจะเริ่มในรอบใหม่ ส่วนข้อมูลรอบเดิมยังคงเก็บไว้เรียกดูย้อนหลัง
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block text-slate-700 font-bold mb-1">ชื่อสถานศึกษา</label>
              <input
                type="text"
                value={schoolSettings.name}
                onChange={(e) => setSchoolSettings({ ...schoolSettings, name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-800"
              />
            </div>

            <div>
              <label className="block text-slate-700 font-bold mb-1">หน่วยงานต้นสังกัด</label>
              <input
                type="text"
                value={schoolSettings.org}
                onChange={(e) => setSchoolSettings({ ...schoolSettings, org: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-medium text-slate-700"
              />
            </div>

            <div>
              <label className="block text-slate-700 font-bold mb-1">ปีการศึกษาปัจจุบัน</label>
              <input
                type="text"
                value={schoolSettings.year}
                onChange={(e) => setSchoolSettings({ ...schoolSettings, year: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold"
              />
            </div>

            <div>
              <label className="block text-slate-700 font-bold mb-1">ภาคเรียนที่</label>
              <select
                value={schoolSettings.semester}
                onChange={(e) => setSchoolSettings({ ...schoolSettings, semester: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold"
              >
                <option value="1">ภาคเรียนที่ 1</option>
                <option value="2">ภาคเรียนที่ 2</option>
              </select>
            </div>
          </div>

          {currentUser.role === 'admin' && (
            <section aria-label="ดาวน์โหลดเอกสารวิชาการ" className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm">
              <p className="font-bold">ดาวน์โหลด ZIP เอกสารจบงานของทุกคน</p>
              <p className="text-xs text-slate-600">เลือกปีและภาคเรียนของเอกสารที่จะสำรองได้โดยไม่ต้องบันทึกการตั้งค่า</p>
              <div className="flex flex-wrap items-end gap-3">
                <label className="grid gap-1 text-xs font-bold">
                  ปีการศึกษาสำหรับสำรอง
                  <input inputMode="numeric" maxLength={4} value={archiveYear || academicPeriod.academicYear}
                    onChange={event => setArchiveYear(event.target.value)}
                    className="w-32 rounded-lg border border-indigo-200 bg-white px-3 py-2" />
                </label>
                <label className="grid gap-1 text-xs font-bold">
                  ภาคเรียนสำหรับสำรอง
                  <select value={archiveSemester || academicPeriod.semester} onChange={event => setArchiveSemester(event.target.value)}
                    className="rounded-lg border border-indigo-200 bg-white px-3 py-2">
                    <option value="1">ภาคเรียนที่ 1</option>
                    <option value="2">ภาคเรียนที่ 2</option>
                  </select>
                </label>
                <button type="button" disabled={Boolean(schoolArchiveProgress) || !/^\d{4}$/.test(archiveYear || academicPeriod.academicYear)}
                  onClick={() => void downloadPreviousSemester(archiveYear || academicPeriod.academicYear, archiveSemester || academicPeriod.semester)}
                  className="rounded-lg bg-indigo-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
                  ดาวน์โหลด ZIP เอกสารจบงานของทุกคน
                </button>
                <button type="button" disabled={Boolean(schoolArchiveProgress) || !/^\d{4}$/.test(archiveYear || academicPeriod.academicYear)}
                  onClick={() => void downloadPreviousSemester(archiveYear || academicPeriod.academicYear, archiveSemester || academicPeriod.semester, true)}
                  className="rounded-lg border border-indigo-200 bg-white px-4 py-2 text-xs font-bold text-indigo-700 disabled:opacity-50">
                  ตรวจและจัดทำทะเบียน Excel
                </button>
              </div>
              {schoolArchiveProgress && <p role="status" className="text-xs">{schoolArchiveProgress}</p>}
              {archiveResult && (
                <div className="space-y-2">
                  <button type="button" onClick={() => saveDocumentBlob(archiveResult.registerBlob, archiveResult.registerName)}
                    className="rounded-lg border border-indigo-200 bg-white px-4 py-2 text-xs font-bold text-indigo-700">
                    บันทึกทะเบียน Excel
                  </button>
                  {archiveResult.failedDocuments.length > 0 && <ul className="list-disc space-y-1 pl-5 text-xs text-rose-800">
                    {archiveResult.failedDocuments.map(item => <li key={item.id}>{item.title} ({item.id}) · {item.reason}</li>)}
                  </ul>}
                </div>
              )}
            </section>
          )}
          {currentUser.role === 'admin' && archiveReminder && (
            <section aria-label="สำรองเอกสารวิชาการ" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
              <p role="status" className="font-bold">เปลี่ยนรอบการศึกษาแล้ว กรุณาดาวน์โหลดเอกสารวิชาการที่จบงานแล้วของรอบเดิม</p>
              <p className="mt-1 text-xs">ZIP รวม PDF ลงนาม ไฟล์แนบ และทะเบียน Excel ของบุคลากรทุกคนในภาคเรียนที่เลือก</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {archiveReminder.semesters.map(semester => (
                  <button key={semester} type="button" disabled={Boolean(schoolArchiveProgress)}
                    onClick={() => void downloadPreviousSemester(archiveReminder.year, semester)}
                    className="rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-bold disabled:opacity-50">
                    ดาวน์โหลด ZIP ภาคเรียน {semester}/{archiveReminder.year}
                  </button>
                ))}
              </div>
            </section>
          )}
          <div className="pt-4 border-t border-slate-100 flex justify-end">
            <button
              onClick={() => void handleSaveSchoolSettings()}
              disabled={schoolSaving}
              className="px-6 py-2.5 rounded-xl bg-[#0b1f3a] text-white font-extrabold text-xs shadow-md hover:bg-[#153e70] flex items-center gap-2 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>บันทึกการตั้งค่า</span>
            </button>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 6: DATABASE & BACKUP                                      */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'backup' && (
        <div className="bg-white rounded-3xl p-6 border border-[#dbe4f0] shadow-xs space-y-6">
          <div>
            <h2 className="text-base font-extrabold text-[#0b1f3a]">
              สถานะฐานข้อมูล MariaDB HostAtom &amp; สำรองข้อมูล
            </h2>
            <p className="text-xs text-slate-400">
              ตรวจสอบการเชื่อมต่อเซิร์ฟเวอร์ MySQL และดาวน์โหลดไฟล์สำรองข้อมูล (Backup)
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-blue-50/50 border border-blue-200 space-y-3">
            <div className="flex items-center gap-2 text-blue-900 font-extrabold text-xs">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
              <span>สถานะ: เชื่อมต่อฐานข้อมูล mmvsc_mmv_school_db บน HostAtom เรียบร้อยแล้ว</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px]">
              <div>
                <span className="text-slate-400 block">Database Server:</span>
                <strong className="text-slate-800 font-mono">localhost:3306</strong>
              </div>
              <div>
                <span className="text-slate-400 block">Database Name:</span>
                <strong className="text-slate-800 font-mono">mmvsc_mmv_school_db</strong>
              </div>
              <div>
                <span className="text-slate-400 block">Database User:</span>
                <strong className="text-slate-800 font-mono">mmvsc_mmv_user</strong>
              </div>
              <div>
                <span className="text-slate-400 block">Domain:</span>
                <strong className="text-slate-800 font-mono">mmvschool.ac.th</strong>
              </div>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">ตรวจความพร้อมฐานข้อมูลและการแจ้งเตือน</h3>
                <p className="text-xs text-slate-500">ตรวจตาราง ผู้รับผิดชอบตาม Pipeline และสถานะเชื่อม LINE โดยไม่ส่งหาเจ้าหน้าที่ทุกคน</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={diagnosticsLoading} onClick={() => void inspectSystem()}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-800 text-xs font-bold disabled:opacity-50">
                  ตรวจสอบระบบ
                </button>
                <button type="button" disabled={diagnosticsLoading} onClick={() => void sendNotificationTest()}
                  className="px-4 py-2 rounded-xl bg-[#0b1f3a] text-white text-xs font-bold disabled:opacity-50">
                  ทดสอบแจ้งเตือนบัญชีของฉัน
                </button>
              </div>
            </div>
            {systemDiagnostics && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="rounded-xl bg-white border border-slate-200 p-3">
                  <span className="text-slate-500">ฐานข้อมูล</span>
                  <strong className="block mt-1 text-slate-900">{systemDiagnostics.database.missingTables.length === 0 ? 'ตารางครบ' : `ขาด ${systemDiagnostics.database.missingTables.length} ตาราง`}</strong>
                </div>
                <div className="rounded-xl bg-white border border-slate-200 p-3">
                  <span className="text-slate-500">LINE Messaging API</span>
                  <strong className="block mt-1 text-slate-900">{systemDiagnostics.line.enabled ? 'ตั้งค่าพร้อม' : 'ยังไม่พร้อม'}</strong>
                </div>
                <div className="rounded-xl bg-white border border-slate-200 p-3">
                  <span className="text-slate-500">ผู้รับผิดชอบที่เชื่อม LINE</span>
                  <strong className="block mt-1 text-slate-900">{systemDiagnostics.workflowRecipients.filter(item => Number(item.line_linked) === 1).length}/{systemDiagnostics.workflowRecipients.length} คน</strong>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <a
              href="/mmv_database.sql"
              download="mmv_database.sql"
              className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center gap-2 transition-all shadow-2xs"
            >
              <Download className="w-4 h-4 text-blue-900" />
              <span>ดาวน์โหลด SQL Seed Database</span>
            </a>

            <button
              onClick={() => {
                const fullBackup = {
                  users,
                  pipelines,
                  vehicles,
                  rooms,
                  schoolSettings,
                  timestamp: new Date().toISOString()
                };
                const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(fullBackup, null, 2));
                const downloadAnchor = document.createElement('a');
                downloadAnchor.setAttribute("href", dataStr);
                downloadAnchor.setAttribute("download", "mmv_system_full_backup.json");
                document.body.appendChild(downloadAnchor);
                downloadAnchor.click();
                downloadAnchor.remove();
                notify('✓ ส่งออกไฟล์สำรองข้อมูลทั้งระบบสำเร็จ!');
              }}
              className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center gap-2 transition-all shadow-2xs cursor-pointer"
            >
              <Download className="w-4 h-4 text-emerald-800" />
              <span>สำรองข้อมูลระบบทั้งหมด (Full JSON Backup)</span>
            </button>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 7: AUDIT LOGS                                             */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'logs' && (
        <div className="bg-white rounded-3xl p-6 border border-[#dbe4f0] shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-extrabold text-[#0b1f3a] flex items-center gap-2">
                <Layers className="w-5 h-5 text-blue-900" />
                <span>บันทึกประวัติการใช้งานและกิจกรรมในระบบ (Audit Trail)</span>
              </h2>
              <p className="text-xs text-slate-400">
                ตรวจสอบการเข้าสู่ระบบ การอนุมัติเอกสาร และการแก้ไขข้อมูลเพื่อความปลอดภัยและโปร่งใส
              </p>
            </div>

            <button
              onClick={() => void loadAuditLogs(true)}
              disabled={auditLoading}
              className="px-3.5 py-1.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-bold transition-all cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${auditLoading ? 'animate-spin' : ''}`} />
              {auditLoading ? 'กำลังโหลด...' : 'รีเฟรชประวัติ'}
            </button>
          </div>

          {auditError ? (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-5 text-sm text-rose-700">{auditError}</div>
          ) : auditLoading && auditLogs.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">กำลังโหลดประวัติจากฐานข้อมูล...</div>
          ) : auditLogs.length === 0 ? (
            <div className="py-12 text-center"><Layers className="w-10 h-10 mx-auto text-slate-200 mb-2" /><p className="font-semibold text-slate-600">ยังไม่มีประวัติการใช้งาน</p><p className="text-xs text-slate-400 mt-1">รายการใหม่จะถูกบันทึกอัตโนมัติเมื่อดำเนินการสำเร็จ</p></div>
          ) : <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-400 font-bold uppercase text-[10px]">
                  <th className="pb-3 px-3">วัน-เวลา</th>
                  <th className="pb-3 px-3">ผู้ดำเนินการ</th>
                  <th className="pb-3 px-3">กิจกรรม / การปฏิบัติงาน</th>
                  <th className="pb-3 px-3">รายละเอียด</th>
                  <th className="pb-3 px-3 text-center">ประเภท</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-3 font-mono text-slate-500 text-[11px] whitespace-nowrap">
                      {new Intl.DateTimeFormat('th-TH', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(log.createdAt))}
                    </td>
                    <td className="py-3 px-3 font-bold text-slate-800">
                      {log.user}
                    </td>
                    <td className="py-3 px-3 font-semibold text-blue-900">
                      {log.action}
                    </td>
                    <td className="py-3 px-3 text-slate-600">
                      {log.details}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        log.type === 'security'
                          ? 'bg-amber-100 text-amber-900 border border-amber-200'
                          : log.type === 'vehicle'
                          ? 'bg-blue-100 text-blue-900 border border-blue-200'
                          : 'bg-emerald-100 text-emerald-900 border border-emerald-200'
                      }`}>
                        {log.type}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>}
        </div>
      )}

        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* MODAL: EDIT ROOM                                              */}
      {/* ------------------------------------------------------------- */}
      {showRoomModal && editingRoom && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-extrabold text-[#0b1f3a] text-sm flex items-center gap-2">
                <Building className="w-4 h-4 text-blue-900" />
                <span>แก้ไขข้อมูลห้องประชุม</span>
              </h3>
              <button onClick={() => setShowRoomModal(false)} className="text-slate-400 p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveRoom} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-700 font-bold mb-1">ชื่อห้องประชุม *</label>
                <input
                  type="text"
                  required
                  value={editingRoom.name}
                  onChange={(e) => setEditingRoom({ ...editingRoom, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-800"
                  placeholder="เช่น ห้องประชุมราชพฤกษ์"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">อาคาร / สถานที่ตั้ง *</label>
                <input
                  type="text"
                  required
                  value={editingRoom.location || ''}
                  onChange={(e) => setEditingRoom({ ...editingRoom, location: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-medium text-slate-800"
                  placeholder="เช่น อาคาร 1 ชั้น 2"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">ความจุห้องประชุม *</label>
                <input
                  type="text"
                  required
                  value={editingRoom.capacity}
                  onChange={(e) => setEditingRoom({ ...editingRoom, capacity: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-800"
                  placeholder="เช่น 80 - 100 ท่าน"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">รูปภาพอาคาร/สถานที่</label>
                {editingRoom.image && (
                  <img
                    src={editingRoom.image}
                    alt="Preview"
                    className="w-full h-36 object-cover rounded-2xl mb-2 border border-slate-200"
                  />
                )}
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      const reader = new FileReader();
                      reader.onloadend = () => {
                        setEditingRoom({ ...editingRoom, image: reader.result as string });
                      };
                      reader.readAsDataURL(file);
                    }
                  }}
                  className="w-full text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 cursor-pointer"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowRoomModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#0b1f3a] text-white font-extrabold shadow-md cursor-pointer"
                >
                  ✓ บันทึกข้อมูล
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: EDIT VEHICLE                                           */}
      {/* ------------------------------------------------------------- */}
      {showVehicleModal && editingVehicle && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-extrabold text-[#0b1f3a] text-sm flex items-center gap-2">
                <Car className="w-4 h-4 text-blue-900" />
                <span>กำหนดข้อมูลรถยนต์และพนักงานขับรถ</span>
              </h3>
              <button onClick={() => setShowVehicleModal(false)} className="text-slate-400 p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveVehicle} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-bold mb-1">หมายเลขทะเบียน *</label>
                  <input
                    type="text"
                    required
                    value={editingVehicle.plateNumber}
                    onChange={(e) => setEditingVehicle({ ...editingVehicle, plateNumber: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold"
                    placeholder="เช่น ขค 1456"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-bold mb-1">จังหวัด</label>
                  <input
                    type="text"
                    value={editingVehicle.province}
                    onChange={(e) => setEditingVehicle({ ...editingVehicle, province: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">ยี่ห้อ &amp; รุ่นรถ</label>
                <input
                  type="text"
                  value={editingVehicle.model}
                  onChange={(e) => setEditingVehicle({ ...editingVehicle, model: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold"
                  placeholder="เช่น Toyota Commuter (ดีเซล)"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-bold mb-1">ประเภทรถ</label>
                  <input
                    type="text"
                    value={editingVehicle.type}
                    onChange={(e) => setEditingVehicle({ ...editingVehicle, type: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-medium"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-bold mb-1">จำนวนที่นั่ง</label>
                  <input
                    type="number"
                    value={editingVehicle.seats}
                    onChange={(e) => setEditingVehicle({ ...editingVehicle, seats: parseInt(e.target.value) || 14 })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">พนักงานขับรถประจำคัน</label>
                <select
                  value={editingVehicle.driverId}
                  onChange={(e) => setEditingVehicle({ ...editingVehicle, driverId: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-800"
                >
                  <option value="">ยังไม่มีคนขับ / รอมอบหมายภายหลัง</option>
                  {users.map(u => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowVehicleModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#0b1f3a] text-white font-extrabold shadow-md cursor-pointer"
                >
                  ✓ บันทึกข้อมูลรถ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: EDIT USER PROFILE                                      */}
      {/* ------------------------------------------------------------- */}
      {showUserEditModal && editingUser && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl max-h-[92vh] overflow-y-auto w-full p-6 shadow-2xl border border-slate-200 space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-extrabold text-[#0b1f3a] text-sm flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-900" />
                <span>{isCreatingUser ? 'เพิ่มบัญชีบุคลากร' : `แก้ไขข้อมูลบุคลากร [${editingUser.id}]`}</span>
              </h3>
              <button onClick={() => setShowUserEditModal(false)} className="text-slate-400 p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="space-y-3 text-xs">
              {isCreatingUser && <div>
                <label className="block text-slate-700 font-bold mb-1">รหัสบุคลากร *</label>
                <input type="text" required readOnly value={editingUser.id} className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-100 font-mono font-bold text-slate-700" />
              </div>}
              <div>
                <label className="block text-slate-700 font-bold mb-1">บัญชีผู้ใช้ (6–20 ตัวอักษร/ตัวเลข){isCreatingUser ? ' *' : ''}</label>
                  <input
                    type="text"
                    required={isCreatingUser}
                    minLength={6}
                    value={editingUser.citizenId || ''}
                    maxLength={20}
                    onChange={(e) => setEditingUser({ ...editingUser, citizenId: e.target.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 20) })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold text-slate-700"
                  />
              </div>
              <div className="grid grid-cols-[96px_1fr] gap-3 items-start">
                <div className="w-24 h-24 rounded-xl overflow-hidden bg-slate-100 border border-slate-200 flex items-center justify-center">
                  {editingUser.photoUrl ? <img src={editingUser.photoUrl} alt="รูปบุคลากร" className="w-full h-full object-cover" /> : <span className="text-[10px] text-slate-400 text-center">ยังไม่มีรูป</span>}
                </div>
                <label className="block text-slate-700 font-bold">รูปประจำตัว
                  <input id="admin-personnel-photo" type="file" accept="image/*" className="hidden" onChange={(e) => {
                    const file = e.target.files?.[0]; if (!file) return;
                    const reader = new FileReader(); reader.onload = () => setEditingUser({ ...editingUser, photoUrl: String(reader.result || '') }); reader.readAsDataURL(file);
                  }} />
                  <span className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0b1f3a] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#153a66]">📷 เพิ่มรูปประจำตัว</span>
                </label>
              </div>
              <div>
                <label className="block text-slate-700 font-bold mb-1">ชื่อ-นามสกุล *</label>
                <input
                  type="text"
                  required
                  value={editingUser.name}
                  onChange={(e) => setEditingUser({ ...editingUser, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-bold mb-1">ตำแหน่ง</label>
                  <select
                    required
                    aria-label="เลือกตำแหน่ง"
                    value={editingUser.position}
                    onChange={(e) => setEditingUser({ ...editingUser, position: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-medium text-slate-800"
                  >
                        <option value="">เลือกตำแหน่ง</option>
                        {keepCurrentOption(personnelPositions, editingUser.position).map(option => <option key={option} value={option}>{option}</option>)}
                      </select>
                </div>
                <div>
                  <label className="block text-slate-700 font-bold mb-1">กลุ่มสาระ / ฝ่ายงาน</label>
                  <select
                    required
                    aria-label="เลือกกลุ่มสาระ / ฝ่ายงาน / กลุ่มงาน"
                    value={editingUser.department}
                    onChange={(e) => setEditingUser({ ...editingUser, department: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-medium text-slate-800"
                  >
                        <option value="">เลือกกลุ่มสาระ / ฝ่ายงาน / กลุ่มงาน</option>
                        {keepCurrentOption(personnelDepartments, editingUser.department).map(option => <option key={option} value={option}>{option}</option>)}
                      </select>
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-slate-700 font-bold">ภาระงานที่ได้รับ</label>
                  <button type="button" onClick={addUserAssignment} className="rounded-lg bg-blue-700 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-blue-800">
                    + เพิ่มภาระงาน
                  </button>
                </div>
                {(editingUser.assignments || []).map((assignment, index) => (
                  <div key={index} className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block text-[10px] font-bold text-slate-500">กลุ่มงาน</label>
                        <select
                          value={assignment.group || ''}
                          onChange={(e) => updateUserAssignment(index, 'group', e.target.value)}
                          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs"
                        >
                          <option value="" disabled>เลือกกลุ่มงาน</option>
                        {keepCurrentOption(personnelWorkGroups, assignment.group).map(group => <option key={group} value={group}>{group}</option>)}
                      </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] font-bold text-slate-500">ชื่องาน</label>
                        <input
                          value={assignment.role || ''}
                          onChange={(e) => updateUserAssignment(index, 'role', e.target.value)}
                          placeholder="เช่น หัวหน้างาน"
                          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
                      <div>
                        <label className="mb-1 block text-[10px] font-bold text-slate-500">หน้าที่ / ขอบเขตงาน</label>
                        <textarea
                          rows={2}
                          value={assignment.duty || assignment.description || ''}
                          onChange={(e) => updateUserAssignment(index, 'duty', e.target.value)}
                          placeholder="เช่น งานทุนการศึกษา, งานนักเรียนประจำ"
                          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs"
                        />
                      </div>
                      <button type="button" onClick={() => removeUserAssignment(index)} className="mb-1 rounded-lg p-2 text-rose-500 hover:bg-rose-50" title="ลบภาระงาน" aria-label="ลบภาระงาน">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
                {(editingUser.assignments || []).length === 0 && <p className="rounded-lg border border-dashed border-slate-300 bg-white px-3 py-3 text-center text-[11px] text-slate-400">ยังไม่มีภาระงาน กด “เพิ่มภาระงาน” เพื่อเพิ่มรายการ</p>}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-bold mb-1">เบอร์โทรศัพท์</label>
                  <input
                    type="text"
                    value={editingUser.phone || ''}
                    onChange={(e) => setEditingUser({ ...editingUser, phone: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-bold mb-1">สิทธิ์ในระบบ</label>
                  <select
                    value={editingUser.role}
                    onChange={(e) => setEditingUser({ ...editingUser, role: e.target.value as User['role'] })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-800"
                  >
                    <option value="teacher">ครูผู้สอน / บุคลากร</option>
                    <option value="admin">ผู้ดูแลระบบ (Admin)</option>
                    <option value="director">ผู้อำนวยการ</option>
                    <option value="deputy_budget">รอง ผอ.งบประมาณ</option>
                    <option value="deputy_personnel">รอง ผอ.บุคคล/วิชาการ</option>
                    <option value="deputy_general">รอง ผอ.บริหารทั่วไป</option>
                    <option value="head">หัวหน้ากลุ่มสาระ</option>
                    <option value="driver">พนักงานขับรถ</option>
                  </select>
                </div>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowUserEditModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#0b1f3a] text-white font-extrabold shadow-md cursor-pointer"
                >
                  ✓ บันทึกข้อมูล
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {newAccountCredentials && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-60 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-extrabold text-[#0b1f3a] text-sm flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-600" /> บันทึกบัญชีใหม่ลงฐานข้อมูลแล้ว
              </h3>
              <button onClick={() => setNewAccountCredentials(null)} className="text-slate-400 p-1 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="text-xs text-slate-600">ข้อมูลเข้าสู่ระบบของ <strong>{newAccountCredentials.name}</strong></div>
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 space-y-3 text-xs">
              <div>
                <div className="font-bold text-emerald-900">บัญชีผู้ใช้ (12–13 หลัก)</div>
                <code className="mt-1 block select-all rounded-xl bg-white border border-emerald-200 px-3 py-2 text-sm font-black tracking-wide">{newAccountCredentials.citizenId}</code>
              </div>
              <div>
                <div className="font-bold text-emerald-900">รหัสผ่านชั่วคราว</div>
                <code className="mt-1 block select-all rounded-xl bg-white border border-emerald-200 px-3 py-2 text-sm font-black tracking-wide">{newAccountCredentials.password}</code>
              </div>
            </div>
            <p className="text-[11px] text-slate-500">ผู้ใช้เข้าสู่ระบบด้วยข้อมูลนี้ และระบบจะให้ตั้งรหัสผ่านใหม่อย่างน้อย 6 ตัวอักษรในครั้งแรก</p>
            <button type="button" onClick={() => setNewAccountCredentials(null)} className="w-full rounded-xl bg-[#0b1f3a] px-4 py-2.5 text-xs font-extrabold text-white">รับทราบและปิดหน้าต่าง</button>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: CONFIRM RESET PASSWORD                                 */}
      {/* ------------------------------------------------------------- */}
      {showResetModal && selectedUserForReset && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-extrabold text-[#0b1f3a] text-sm flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-rose-600" />
                <span>ยืนยันการรีเซ็ตรหัสผ่าน</span>
              </h3>
              <button onClick={() => setShowResetModal(false)} className="text-slate-400 p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 bg-rose-50 rounded-2xl border border-rose-200 text-xs text-rose-800 space-y-1.5">
              <div>ต้องการรีเซ็ตรหัสผ่านของ <strong>{selectedUserForReset.name}</strong> หรือไม่?</div>
              <div className="text-[11px] text-rose-700">
                ระบบจะสร้างรหัสผ่านชั่วคราวแบบสุ่มและบังคับให้ผู้ใช้ตั้งรหัสใหม่เมื่อเข้าสู่ระบบครั้งถัดไป
              </div>
            </div>

            {temporaryPassword && (
              <div className="p-4 bg-amber-50 rounded-2xl border border-amber-200 text-xs text-amber-900 space-y-2">
                <div className="font-bold">รหัสผ่านชั่วคราว (แสดงครั้งเดียว)</div>
                <code className="block select-all rounded-xl bg-white border border-amber-300 px-3 py-2 text-sm font-black tracking-wide">
                  {temporaryPassword}
                </code>
                <div className="text-[11px]">ส่งให้เจ้าของบัญชีผ่านช่องทางส่วนตัว แล้วปิดหน้าต่างนี้</div>
              </div>
            )}

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                onClick={() => {
                  setShowResetModal(false);
                  setSelectedUserForReset(null);
                  setTemporaryPassword('');
                }}
                className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                onClick={() => void handleResetPassword()}
                disabled={isResettingPassword || temporaryPassword !== ''}
                className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-xs shadow-md cursor-pointer"
              >
                {temporaryPassword ? 'สร้างรหัสผ่านแล้ว' : isResettingPassword ? 'กำลังสร้าง...' : '✓ ยืนยันรีเซ็ตรหัสผ่าน'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
