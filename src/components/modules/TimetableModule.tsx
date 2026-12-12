'use client';

import { useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';

type Lesson = { day: number; period: number; classGroup: string; teacher: string; room: string; subjectCode: string };

const lessons: Lesson[] = [];

export function TimetableModule() {
  const { t } = useLanguage();
  const [view, setView] = useState<'classGroup' | 'teacher' | 'room'>('classGroup');
  const [selection, setSelection] = useState('');
  const options = [...new Set(lessons.map(lesson => lesson[view]))];
  const visible = lessons.filter(lesson => !selection || lesson[view] === selection);
  const labels = {
    classGroup: t('ตารางเรียนนักเรียน', 'Student timetable'),
    teacher: t('ตารางสอนครู', 'Teacher timetable'),
    room: t('ตารางการใช้ห้อง', 'Room timetable'),
  };
  const weekdays = [t('จันทร์', 'Monday'), t('อังคาร', 'Tuesday'), t('พุธ', 'Wednesday'), t('พฤหัสบดี', 'Thursday'), t('ศุกร์', 'Friday')];

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
      <header>
        <h2 className="text-xl font-bold text-slate-900">{t('ระบบตารางเรียน', 'Timetable')}</h2>
        <p className="text-sm text-slate-600">{t('ภาคเรียนที่ 2 ปีการศึกษา 2569', 'Semester 2, Academic Year 2569 (B.E.)')}</p>
      </header>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(labels) as Array<keyof typeof labels>).map(key => (
          <button key={key} type="button" aria-pressed={view === key}
            onClick={() => { setView(key); setSelection(''); }}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold aria-pressed:bg-teal-700 aria-pressed:text-white">
            {labels[key]}
          </button>
        ))}
      </div>
            {lessons.length === 0 ? (
        <p role="status" className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
          {t('กำลังอัปเดตข้อมูล', 'Timetable data is being updated')} · {labels[view]}
        </p>
      ) : (
        <>
    <label className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            {labels[view]}
            <select value={selection} onChange={event => setSelection(event.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2">
              <option value="">{t('ทั้งหมดที่ตรวจแล้ว', 'All verified entries')}</option>
              {options.map(option => <option key={option}>{option}</option>)}
            </select>
          </label>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[36rem] text-left text-sm">
              <caption className="sr-only">{labels[view]}</caption>
              <thead className="bg-slate-50 text-slate-700">
                <tr>{[t('วัน', 'Day'), t('คาบ', 'Period'), t('ชั้นเรียน', 'Class'), t('รหัสวิชา', 'Subject code'), t('ครู', 'Teacher'), t('ห้อง', 'Room')].map(label => (
                  <th key={label} scope="col" className="px-3 py-2">{label}</th>
                ))}</tr>
              </thead>
              <tbody>
                {visible.map(lesson => (
                  <tr key={lesson.day + '-' + lesson.period + '-' + lesson.classGroup} className="border-t border-slate-200">
                    <td className="px-3 py-2">{weekdays[lesson.day - 1]}</td>
                    <td className="px-3 py-2">{lesson.period}</td>
                    <td className="px-3 py-2">{lesson.classGroup}</td>
                    <td className="px-3 py-2">{lesson.subjectCode}</td>
                    <td className="px-3 py-2">{lesson.teacher}</td>
                    <td className="px-3 py-2">{lesson.room}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
</section>
  );
}
