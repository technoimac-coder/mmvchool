'use client';

import { useId, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';

const buddhistDate = new Intl.DateTimeFormat('th-TH-u-ca-buddhist', { dateStyle: 'long', timeZone: 'UTC' });
const buddhistMonth = new Intl.DateTimeFormat('th-TH-u-ca-buddhist', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const weekdays = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const isoDate = (date: Date) => date.toISOString().slice(0, 10);

export function BuddhistLeaveDatePicker({ label, value, onChange }: {
  label: string;
  value: string;
  onChange: (date: string) => void;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const today = new Date();
  const todayDate = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
  const selected = value ? new Date(value + 'T00:00:00Z') : null;
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(todayDate);
  const first = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), 1));
  const count = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0)).getUTCDate();
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  const select = (date: string) => {
    onChange(date);
    close();
  };
  const shift = (offset: number) => setMonth(new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + offset, 1)));

  return (
    <div className="relative" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }} onKeyDown={event => {
      if (open && event.key === 'Escape') {
        event.stopPropagation();
        close();
      }
    }}>
      <span id={id} className="mb-1 block font-semibold text-emerald-900">{label}</span>
      <button ref={trigger} type="button" aria-labelledby={id + ' ' + id + '-value'} aria-expanded={open} aria-controls={open ? id + '-calendar' : undefined}
        onClick={() => {
          if (!open) setMonth(selected && Number.isFinite(selected.valueOf()) ? selected : todayDate);
          setOpen(!open);
        }}
        className="flex w-full items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-2 text-left">
        <span id={id + '-value'}>{selected && Number.isFinite(selected.valueOf()) ? buddhistDate.format(selected) : 'เลือกวันที่ (พ.ศ.)'}</span>
        <CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0" />
      </button>
      {open && (
        <div id={id + '-calendar'} role="group" aria-label={label} className="absolute bottom-full left-0 z-20 mb-2 w-60 max-w-[calc(100vw-3rem)] rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
          <div className="flex items-center justify-between">
            <button type="button" aria-label="เดือนก่อนหน้า" onClick={() => shift(-1)} className="rounded p-2 hover:bg-slate-100"><ChevronLeft className="h-4 w-4" /></button>
            <span aria-live="polite" className="font-bold">{buddhistMonth.format(month)}</span>
            <button type="button" aria-label="เดือนถัดไป" onClick={() => shift(1)} className="rounded p-2 hover:bg-slate-100"><ChevronRight className="h-4 w-4" /></button>
          </div>
          <div className="grid grid-cols-7 text-center">
            {weekdays.map(day => <span key={day} className="py-1 text-slate-500">{day}</span>)}
            {Array.from({ length: first.getUTCDay() }, (_, index) => <span key={'empty-' + index} />)}
            {Array.from({ length: count }, (_, index) => {
              const day = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), index + 1));
              const date = isoDate(day);
              return <button key={date} type="button" aria-label={buddhistDate.format(day)} aria-pressed={date === value}
                aria-current={date === isoDate(todayDate) ? 'date' : undefined} onClick={() => select(date)}
                className="rounded py-1.5 hover:bg-emerald-50 aria-pressed:bg-emerald-700 aria-pressed:text-white">{index + 1}</button>;
            })}
          </div>
          <div className="mt-1 flex justify-between border-t border-slate-100 pt-1">
            <button type="button" onClick={() => select('')} className="px-2 py-1 text-slate-600">ล้าง</button>
            <button type="button" onClick={() => select(isoDate(todayDate))} className="px-2 py-1 font-semibold text-emerald-800">วันนี้</button>
          </div>
        </div>
      )}
    </div>
  );
}
