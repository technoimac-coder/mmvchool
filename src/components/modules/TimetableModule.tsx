'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useApp } from '../../context/AppContext';
import { timetableApi } from '../../lib/api';
import { useLanguage } from '../../context/LanguageContext';

type Lesson = {
  lesson_id: string;
  teacher_id: string;
  teacher_name: string;
  schedule_profile_id: string;
  schedule_label: string;
  day_order: number;
  period: number | null;
  start_time: string | null;
  end_time: string | null;
  course_code: string;
  activity: string;
  class_group: string;
  room: string;
};

const pageSize = 40;
const schoolClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Bangkok',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function readSchoolClock() {
  const parts = schoolClock.formatToParts(new Date());
  const weekday = parts.find(part => part.type === 'weekday')?.value ?? '';
  const hour = parts.find(part => part.type === 'hour')?.value;
  const minute = parts.find(part => part.type === 'minute')?.value;
  return {
    day: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].indexOf(weekday) + 1,
    time: hour && minute ? hour + ':' + minute : '',
  };
}
const normalize = (value: string | null) => (value ?? '').normalize('NFKC').trim().toLowerCase();
const inputClass = 'min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="flex min-w-0 flex-col gap-1 text-sm font-semibold text-slate-700">{label}{children}</label>;
}

export function TimetableModule() {
  const { t } = useLanguage();
  const { currentUser, users, substituteLessons } = useApp();
  const canEdit = currentUser.role === 'admin' || currentUser.role === 'director';
  const [managing, setManaging] = useState(false);
  const [profile, setProfile] = useState('');
  const [previousCourse, setPreviousCourse] = useState('');
  const [replacement, setReplacement] = useState('');
  const [newCourse, setNewCourse] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
    const [saved, setSaved] = useState(false);
  const [lessons, setLessons] = useState<Lesson[] | null>(null);
  const teacherOptions = users.filter(user => user.status !== 'inactive' && user.role !== 'driver');

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit || !profile || !affected.length || !hasChanges || saving) return;
    setSaving(true);
    setSaveError('');
    setSaved(false);
    try {
      const data = await timetableApi.updateProfile<Lesson>({
        schedule_profile_id: profile,
        previous_course_code: previousCourse || null,
        teacher_id: replacement || null,
        course_code: changedCourse || null,
      });
      setLessons(data);
      setPreviousCourse(changedCourse || previousCourse);
      setReplacement('');
      setNewCourse('');
      setPage(0);
      setSaved(true);
    } catch {
      setSaveError(t('บันทึกตารางสอนไม่สำเร็จ กรุณาลองใหม่', 'Could not save the timetable. Please try again.'));
    } finally {
      setSaving(false);
    }
  }

const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [day, setDay] = useState('');
  const [period, setPeriod] = useState('');
  const [time, setTime] = useState('');
  const [teacher, setTeacher] = useState('');
  const [group, setGroup] = useState('');
  const [room, setRoom] = useState('');
  const [page, setPage] = useState(0);
  const [weekly, setWeekly] = useState(false);
  const [substituteDate, setSubstituteDate] = useState('');

  const [clock, setClock] = useState<ReturnType<typeof readSchoolClock> | null>(null);

  useEffect(() => {
    const refreshClock = () => setClock(readSchoolClock());
    refreshClock();
    const timer = window.setInterval(refreshClock, 15_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/timetable.php', { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error('Timetable request failed');
        const result = await response.json();
        if (!Array.isArray(result.data)) throw new Error('Invalid timetable data');
        if (!controller.signal.aborted) setLessons(result.data);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);

  const weekdays = [t('จันทร์', 'Monday'), t('อังคาร', 'Tuesday'), t('พุธ', 'Wednesday'), t('พฤหัสบดี', 'Thursday'), t('ศุกร์', 'Friday')];
    const profiles = new Map((lessons ?? []).map(row => [row.schedule_profile_id, row.schedule_label]));
  const profileRows = (lessons ?? []).filter(row => row.schedule_profile_id === profile);
  const profileTeachers = [...new Set(profileRows.map(row => row.teacher_name))];
  const profileCourses = [...new Set(profileRows.map(row => row.course_code).filter(Boolean))].sort();
  const affected = previousCourse ? profileRows.filter(row => row.course_code === previousCourse) : profileRows;
  const changedCourse = previousCourse && newCourse.trim() !== previousCourse ? newCourse.trim() : '';
  const hasChanges = Boolean(replacement || changedCourse);
const teacherQuery = normalize(teacher);
  const periods = [...new Set((lessons ?? []).flatMap(row => row.period == null ? [] : [row.period]))].sort((a, b) => a - b);
  const selectedDate = substituteDate || (clock ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Bangkok' }).format(new Date()) : '');
  const selectedWeekday = selectedDate ? new Date(selectedDate + 'T00:00:00Z').getUTCDay() : 0;
  const classKey = (value: string) => normalize(value).replace(/^ม\.?\s*/, '').replace(/\s/g, '');
  const activeAssignments = substituteLessons.filter(assignment =>
    assignment.date === selectedDate && assignment.stage !== 'rejected' && assignment.status !== 'rejected'
  );
  const assignmentsByLesson = new Map((lessons ?? []).filter(row =>
    row.day_order === selectedWeekday && row.period !== null && row.class_group && row.course_code
  ).map(row => {
    const assignments = activeAssignments.filter(assignment => {
      const range = assignment.periodLabel?.trim().match(/^(\d+)\s*[-–]\s*(\d+)$/);
      const slot = row.period ?? 0;
      const coversPeriod = range ? Number(range[1]) <= slot && slot <= Number(range[2]) : assignment.period === slot;
      return coversPeriod && normalize(assignment.originalTeacherId) === normalize(row.teacher_id) &&
        classKey(assignment.gradeLevel) === classKey(row.class_group) &&
        normalize(assignment.subjectCode) === normalize(row.course_code);
    });
    return [row.lesson_id, assignments.length === 1 ? assignments[0] : undefined] as const;
  }));
  const matchesTeacher = (row: Lesson) => {
    const assignment = assignmentsByLesson.get(row.lesson_id);
    return !teacherQuery || [row.teacher_id, row.teacher_name, assignment?.substituteTeacherId, assignment?.substituteTeacherName]
      .some(value => normalize(value ?? '').includes(teacherQuery));
  };
  const substituteDetails = (row: Lesson) => {
    const assignment = assignmentsByLesson.get(row.lesson_id);
    if (!assignment) return null;
    return (
      <div className="mt-1 rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-950">
        <p className="font-semibold">{t('สอนแทน', 'Substitute')}{' · '}{assignment.substituteTeacherName}</p>
        <p>{[assignment.subjectName, assignment.subjectCode].filter(Boolean).join(' · ')}</p>
        {assignment.stage === 'pending_ack' && <p>{t('รอครูรับทราบ', 'Awaiting confirmation')}</p>}
      </div>
    );
  };
  const matching = (lessons ?? []).filter(row =>
    (!day || String(row.day_order) === day) &&
    (!period || String(row.period) === period) &&
    (!time || (row.start_time && row.end_time && row.start_time <= time && time < row.end_time)) &&
    matchesTeacher(row) &&
    normalize(row.class_group).includes(normalize(group)) &&
    normalize(row.room).includes(normalize(room))
  );
  const isCurrent = (row: Lesson) => Boolean(
    clock?.time && row.day_order === clock.day && row.start_time && row.end_time &&
    row.start_time <= clock.time && clock.time < row.end_time
  );
  const currentLessons = matching.filter(isCurrent);
  const orderedLessons = currentLessons.length
    ? [...currentLessons, ...matching.filter(row => !isCurrent(row))]
    : matching;

  const change = (setter: (value: string) => void) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setter(event.target.value);
    setPage(0);
  };
  const all = t('ทั้งหมด', 'All');
  const slotRows = new Map<string, Lesson[]>();
  if (weekly) {
    for (const row of matching) {
      const key = row.day_order + ':' + (row.period ?? '');
      const lessonsInSlot = slotRows.get(key);
      if (lessonsInSlot) lessonsInSlot.push(row);
      else slotRows.set(key, [row]);
    }
  }
  const shownDays = day ? [Number(day)] : weekdays.map((_, index) => index + 1);
  const shownPeriods = period ? [Number(period)] : [...periods, ...(matching.some(row => row.period == null) ? [null] : [])];

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
      <header>
        <h2 className="text-xl font-bold text-slate-900">{t('ระบบตารางเรียน', 'Timetable')}</h2>
        <p className="text-sm text-slate-600">{t('ภาคเรียนที่ 2 ปีการศึกษา 2569', 'Semester 2, Academic Year 2569 (B.E.)')}</p>
        {clock && (
          <p className="mt-1 text-sm font-medium text-teal-800">
            {t('เวลาไทย', 'Thailand time')} {clock.time}
            {lessons !== null && !error && ' · ' + (currentLessons.length
              ? t('กำลังสอน', 'In progress') + ' ' + currentLessons.length + ' ' + t('รายการ', 'entries')
              : t('ไม่มีคาบที่กำลังสอนตามตัวกรอง', 'No matching lessons in progress'))}
          </p>
        )}
      </header>

      {canEdit && (
        <button type="button" aria-pressed={managing} disabled={saving}
          onClick={() => setManaging(!managing)}
          className="rounded-lg border border-teal-200 px-3 py-2 text-sm font-semibold text-teal-800">
          {managing ? t('กลับไปดูตารางเรียน', 'Back to timetable') : t('จัดการข้อมูลตารางสอน', 'Manage timetable data')}
        </button>
      )}

      {canEdit && managing ? (
        <form onSubmit={saveProfile} className="space-y-4 rounded-xl border border-teal-200 bg-teal-50 p-4">
          <h3 className="font-semibold">{t('จัดการข้อมูลตารางสอน', 'Manage timetable data')}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('ตารางต้นฉบับ', 'Source profile')}>
              <select required disabled={saving} className={inputClass} value={profile} onChange={event => {
                setProfile(event.target.value);
                setPreviousCourse('');
                setNewCourse('');
                setReplacement('');
                setSaved(false);
                setSaveError('');
              }}>
                <option value="">{t('เลือกตารางต้นฉบับ', 'Choose a source profile')}</option>
                {[...profiles].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true })).map(([id, name]) =>
                  <option key={id} value={id}>{id} · {name}</option>
                )}
              </select>
            </Field>
            <Field label={t('รายวิชาที่ต้องการแก้ไข', 'Subject to update')}>
              <select disabled={!profile || saving} className={inputClass} value={previousCourse} onChange={event => {
                setPreviousCourse(event.target.value);
                setNewCourse('');
                setSaved(false);
              }}>
                <option value="">{t('ทุกคาบในตาราง', 'All lessons in the profile')}</option>
                {profileCourses.map(code => <option key={code} value={code}>{code}</option>)}
              </select>
            </Field>
            <Field label={t('ครูผู้สอนคนใหม่', 'New teacher')}>
              <select disabled={!profile || saving} className={inputClass} value={replacement}
                onChange={event => { setReplacement(event.target.value); setSaved(false); }}>
                <option value="">{t('คงครูผู้สอนเดิม', 'Keep current teacher')}</option>
                {teacherOptions.map(user => <option key={user.id} value={user.id}>{user.name} ({user.id})</option>)}
              </select>
            </Field>
            <Field label={t('รหัสวิชาใหม่', 'New subject code')}>
              <input disabled={!previousCourse || saving} className={inputClass} value={newCourse} maxLength={64}
                placeholder={t('เลือกรายวิชาเดิมก่อน', 'Choose the existing subject first')}
                onChange={event => { setNewCourse(event.target.value); setSaved(false); }} />
            </Field>
          </div>
          {profile && (
            <p className="text-sm text-slate-700">
              {t('ครูในตาราง', 'Teachers in profile')} {profileTeachers.join(', ')} · {affected.length} {t('คาบที่เลือก', 'selected lessons')}
            </p>
          )}
          {saveError && <p role="alert" className="text-sm text-red-800">{saveError}</p>}
          {saved && <p role="status" className="text-sm font-medium text-teal-800">{t('บันทึกข้อมูลตารางสอนแล้ว', 'Timetable data saved')}</p>}
          <button type="submit" disabled={saving || !affected.length || !hasChanges}
            className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
            {saving ? t('กำลังบันทึก', 'Saving') : t('บันทึกข้อมูลตารางสอน', 'Save timetable data')}
          </button>
        </form>
      ) : (
        <>
      <div className="grid gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-2 xl:grid-cols-3">
        <Field label={t('วัน', 'Day')}>
          <select className={inputClass} value={day} onChange={change(setDay)}>
            <option value="">{all}</option>
            {weekdays.map((label, index) => <option key={label} value={index + 1}>{label}</option>)}
          </select>
        </Field>
        <Field label={t('วันที่แสดงการสอนแทน', 'Substitute teaching date')}>
          <input className={inputClass} type="date" value={selectedDate} onChange={change(setSubstituteDate)} />
        </Field>
        <Field label={t('คาบ', 'Period')}>
          <select className={inputClass} value={period} onChange={change(setPeriod)}>
            <option value="">{all}</option>
            {periods.map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        </Field>
        <Field label={t('ค้นหาคาบ ณ เวลา', 'Find lessons at time')}>
          <input className={inputClass} type="time" value={time} onChange={change(setTime)} />
        </Field>
        <Field label={t('ชื่อหรือรหัสครู', 'Teacher name or ID')}>
          <input className={inputClass} type="search" value={teacher} onChange={change(setTeacher)} placeholder="MMV07" />
        </Field>
        <Field label={t('ระดับชั้น / ห้อง', 'Class group')}>
          <input className={inputClass} type="search" value={group} onChange={change(setGroup)} placeholder="6/4" />
        </Field>
        <Field label={t('ห้องเรียน', 'Room')}>
          <input className={inputClass} type="search" value={room} onChange={change(setRoom)} placeholder="106" />
        </Field>
      </div>

      {error ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-800">
          {t('โหลดตารางเรียนไม่สำเร็จ', 'Could not load the timetable')}{' '}
          <button className="rounded px-2 py-1 font-semibold underline" onClick={() => { setError(false); setAttempt(attempt + 1); }}>
            {t('ลองใหม่', 'Retry')}
          </button>
        </div>
      ) : lessons === null ? (
        <p role="status" className="text-sm text-slate-600">{t('กำลังโหลดตารางเรียน', 'Loading timetable')}</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {[false, true].map(grid => (
              <button key={String(grid)} type="button" aria-pressed={weekly === grid}
                onClick={() => setWeekly(grid)}
                className="rounded-lg border px-3 py-2 text-sm font-semibold aria-pressed:bg-teal-700 aria-pressed:text-white">
                {grid ? t('ตารางรายสัปดาห์', 'Weekly grid') : t('รายการ', 'List')}
              </button>
            ))}
          </div>
          <p role="status" className="text-sm text-slate-600">{t('พบ', 'Found')} {matching.length.toLocaleString()} {t('รายการ', 'entries')}</p>
          {weekly && matching.length > 0 ? (
            <div className="overflow-x-auto rounded-xl border border-slate-200" tabIndex={0}
              role="region" aria-label={t('ตารางรายสัปดาห์', 'Weekly grid')}>
              <table className="w-full border-collapse text-left text-sm">
                <thead className="bg-slate-100">
                  <tr>
                    <th scope="col" className="sticky left-0 bg-slate-100 p-3">{t('วัน', 'Day')}</th>
                    {shownPeriods.map(value => (
                      <th key={String(value)} scope="col" className="min-w-40 border-l border-slate-200 p-3">
                        {value === null ? t('ไม่ระบุคาบ', 'Unspecified period') : t('คาบ', 'Period') + ' ' + value}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shownDays.map(value => (
                    <tr key={value} className="border-t border-slate-200 align-top">
                      <th scope="row" className="sticky left-0 whitespace-nowrap bg-slate-50 p-3">{weekdays[value - 1]}</th>
                      {shownPeriods.map(slot => (
                        <td key={String(slot)} className="border-l border-slate-200 p-2">
                          <ul className="max-h-72 space-y-2 overflow-y-auto">
                            {(slotRows.get(value + ':' + (slot ?? '')) ?? []).map(row => (
                              <li key={row.lesson_id} className={`rounded-lg p-2 ${isCurrent(row) ? 'bg-teal-50 ring-1 ring-teal-300' : 'bg-slate-50'}`}>
                                <p className="font-semibold">{[row.course_code, row.activity].filter(Boolean).join(' · ')}</p>
                                <p>{row.teacher_name} <span className="text-slate-600">{row.teacher_id}</span></p>
                                {substituteDetails(row)}
                                <p>{[row.class_group && (t('ชั้น', 'Class') + ' ' + row.class_group), row.room && (t('ห้อง', 'Room') + ' ' + row.room)].filter(Boolean).join(' · ')}</p>
                                <p className="whitespace-nowrap text-slate-600">{[row.start_time, row.end_time].filter(Boolean).join(' – ')}</p>
                                <small className="text-slate-600" title={row.schedule_label}>{t('ตารางต้นฉบับ', 'Source profile')} {row.schedule_profile_id}</small>

                              </li>
                            ))}
                          </ul>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[48rem] text-left text-sm">
              <caption className="sr-only">{t('ผลการค้นหาตารางเรียน', 'Timetable search results')}</caption>
              <thead className="bg-slate-100 text-slate-700">
                <tr>{[
                  t('วัน', 'Day'), t('คาบ', 'Period'), t('เวลา', 'Time'), t('ครู', 'Teacher'),
                  t('วิชา / กิจกรรม', 'Subject / activity'), t('ระดับชั้น / ห้อง', 'Class group'),
                  t('ห้องเรียน', 'Room'), t('ตารางต้นฉบับ', 'Source profile'),
                ].map(label => <th key={label} scope="col" className="px-3 py-2">{label}</th>)}</tr>
              </thead>
              <tbody>
                {orderedLessons.slice(page * pageSize, (page + 1) * pageSize).map(row => (
                  <tr key={row.lesson_id} className={`border-t border-slate-200 ${isCurrent(row) ? 'bg-teal-50' : ''}`}>
                    <td className="whitespace-nowrap px-3 py-2">{weekdays[row.day_order - 1]}</td>
                    <td className="px-3 py-2">{row.period}</td>
                    <td className="whitespace-nowrap px-3 py-2">{[row.start_time, row.end_time].filter(Boolean).join(' – ')}
                      {isCurrent(row) && <small className="block font-semibold text-teal-800">{t('กำลังสอน', 'In progress')}</small>}
                    </td>
                    <td className="px-3 py-2">{row.teacher_name}<small className="block text-slate-600">{row.teacher_id}</small>{substituteDetails(row)}</td>
                    <td className="px-3 py-2">{[row.course_code, row.activity].filter(Boolean).join(' · ')}</td>
                    <td className="px-3 py-2">{row.class_group}</td>
                    <td className="px-3 py-2">{row.room}</td>
                    <td className="px-3 py-2" title={row.schedule_label}>{row.schedule_profile_id}</td>
                  </tr>
                ))}
                {!matching.length && <tr><td colSpan={8} className="p-4 text-center text-slate-600">{t('ไม่พบรายการตามตัวกรอง', 'No matching entries')}</td></tr>}
              </tbody>
            </table>
          </div>
          )}
          {!weekly && matching.length > pageSize && (
            <nav aria-label={t('หน้าผลการค้นหา', 'Search results pages')} className="flex items-center justify-end gap-3 text-sm">
              <button className="rounded-lg border px-3 py-2 disabled:opacity-50" disabled={page === 0} onClick={() => setPage(page - 1)}>{t('ก่อนหน้า', 'Previous')}</button>
              <span>{page + 1} / {Math.ceil(matching.length / pageSize)}</span>
              <button className="rounded-lg border px-3 py-2 disabled:opacity-50" disabled={(page + 1) * pageSize >= matching.length} onClick={() => setPage(page + 1)}>{t('ถัดไป', 'Next')}</button>
            </nav>
          )}
        </>
      )}
        </>
      )}
    </section>
  );
}
