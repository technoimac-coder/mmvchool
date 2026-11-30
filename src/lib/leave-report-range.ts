import { leaveScheduleDates, leaveScheduleTotal } from './leave-schedule';
import type { LeaveRequest } from '../types';

export function leaveDaysInReportRange(
  request: Pick<LeaveRequest, 'startDate' | 'endDate' | 'totalDays' | 'leaveSchedule'>,
  from: string,
  to: string,
): { days: number; estimated: boolean } {
  const { startDate, endDate, leaveSchedule } = request;
  const total = Number(request.totalDays) || 0;
  const withinRange = (date: string) => (!from || date >= from) && (!to || date <= to);

  if (withinRange(startDate) && withinRange(endDate)) return { days: total, estimated: false };
  if ((to && startDate > to) || (from && endDate < from)) return { days: 0, estimated: false };
  if (leaveSchedule?.length) {
    return { days: leaveScheduleTotal(leaveSchedule.filter(day => withinRange(day.date))), estimated: false };
  }

  const weekdays = leaveScheduleDates(startDate, endDate).filter(day => day.period !== 'none');
  if (weekdays.length && total === weekdays.length) {
    return { days: weekdays.filter(day => withinRange(day.date)).length, estimated: false };
  }

  // Older requests store the total alone. Estimate their cumulative days so adjacent reports add up.
  const dayIndex = (date: string) => Date.parse(date + 'T00:00:00Z') / 86_400_000;
  const useWeekdays = weekdays.length > 0 && total <= weekdays.length;
  const count = useWeekdays ? weekdays.length : dayIndex(endDate) - dayIndex(startDate) + 1;
  if (!Number.isFinite(count) || count <= 0) return { days: 0, estimated: true };
  const before = from && from > startDate
    ? (useWeekdays ? weekdays.filter(day => day.date < from).length : dayIndex(from) - dayIndex(startDate))
    : 0;
  const through = to && to < endDate
    ? (useWeekdays ? weekdays.filter(day => day.date <= to).length : dayIndex(to) - dayIndex(startDate) + 1)
    : count;
  const cumulativeDays = (elapsed: number) => elapsed === count ? total : Math.round((total * elapsed / count) * 2) / 2;
  return {
    days: Math.max(0, cumulativeDays(through) - cumulativeDays(before)),
    estimated: total !== count,
  };
}
