import type { AttendanceRecord, ScheduleRule, WorkerPayrollSummary } from '../types/attendance';

export function getTodayDateStr(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentTimeStr(date = new Date()): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  const s = String(date.getSeconds()).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export function timeToMinutes(hhmm: string): number {
  const clean = hhmm.trim();
  const parts = clean.split(':');
  if (parts.length < 2) return 0;
  const h = parseInt(parts[0], 10) || 0;
  const m = parseInt(parts[1], 10) || 0;
  return h * 60 + m;
}

export function formatMinutesToHHMM(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m`;
}

const WEEKDAYS_ES = [
  'domingo',
  'lunes',
  'martes',
  'miercoles',
  'jueves',
  'viernes',
  'sabado',
];

function normalizeText(val: string): string {
  return val
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

/**
 * Busca el horario aplicable para un trabajador en una fecha dada:
 * 1) Coincidencia exacta por fecha (YYYY-MM-DD)
 * 2) Coincidencia por día de semana ('lunes', 'martes', etc.)
 * 3) Coincidencia 'lunes a viernes' / 'lun-vie' (si es día laboral)
 * 4) Regla general 'todos'
 */
export function findScheduleForWorker(
  schedules: ScheduleRule[],
  workerId: string,
  dateStr: string
): ScheduleRule | undefined {
  const workerSchedules = schedules.filter(
    (s) => s.workerId.trim().toLowerCase() === workerId.trim().toLowerCase()
  );
  if (workerSchedules.length === 0) return undefined;

  // 1. Exact date
  const exactDate = workerSchedules.find((s) => s.dayOrDate.trim() === dateStr);
  if (exactDate) return exactDate;

  // Determine weekday
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const dayIdx = dt.getDay(); // 0 = domingo, 1 = lunes...
  const weekdayName = WEEKDAYS_ES[dayIdx];

  const byWeekday = workerSchedules.find((s) =>
    normalizeText(s.dayOrDate).includes(weekdayName)
  );
  if (byWeekday) return byWeekday;

  if (dayIdx >= 1 && dayIdx <= 5) {
    const monFri = workerSchedules.find((s) => {
      const norm = normalizeText(s.dayOrDate);
      return norm.includes('lunes a viernes') || norm.includes('lun-vie') || norm.includes('laboral');
    });
    if (monFri) return monFri;
  }

  return workerSchedules.find((s) => {
    const norm = normalizeText(s.dayOrDate);
    return norm === 'todos' || norm === 'general' || norm === '';
  });
}

export function calculateCheckInMetrics(
  checkInTime: string,
  scheduledEntry?: string,
  toleranceMinutes = 0
): {
  status: 'A TIEMPO' | 'TARDANZA' | 'SIN HORARIO';
  lateMinutes: number;
  earlyEntryMinutes: number;
} {
  if (!scheduledEntry || scheduledEntry === '--:--') {
    return { status: 'SIN HORARIO', lateMinutes: 0, earlyEntryMinutes: 0 };
  }
  const actualMin = timeToMinutes(checkInTime);
  const schedMin = timeToMinutes(scheduledEntry);
  const diff = actualMin - schedMin;

  if (diff > toleranceMinutes) {
    return { status: 'TARDANZA', lateMinutes: diff, earlyEntryMinutes: 0 };
  }
  if (diff < 0) {
    return { status: 'A TIEMPO', lateMinutes: 0, earlyEntryMinutes: Math.abs(diff) };
  }
  return { status: 'A TIEMPO', lateMinutes: 0, earlyEntryMinutes: 0 };
}

export function calcWorkedMinutes(checkInTime?: string, checkOutTime?: string): number {
  if (!checkInTime || !checkOutTime) return 0;
  const diff = timeToMinutes(checkOutTime) - timeToMinutes(checkInTime);
  return diff > 0 ? diff : 0;
}

export function calculateCheckOutMetrics(
  checkOutTime: string,
  scheduledExit?: string
): { earlyLeaveMinutes: number; overtimeMinutes: number } {
  if (!scheduledExit || scheduledExit === '--:--') {
    return { earlyLeaveMinutes: 0, overtimeMinutes: 0 };
  }
  const actualMin = timeToMinutes(checkOutTime);
  const schedMin = timeToMinutes(scheduledExit);
  const diff = actualMin - schedMin;

  if (diff > 0) {
    return { earlyLeaveMinutes: 0, overtimeMinutes: diff };
  }
  if (diff < 0) {
    return { earlyLeaveMinutes: Math.abs(diff), overtimeMinutes: 0 };
  }
  return { earlyLeaveMinutes: 0, overtimeMinutes: 0 };
}

export function buildPayrollSummaries(records: AttendanceRecord[]): WorkerPayrollSummary[] {
  const map = new Map<string, WorkerPayrollSummary>();

  for (const r of records) {
    const existing = map.get(r.workerId) || {
      workerId: r.workerId,
      workerName: r.workerName,
      role: r.role,
      daysWorked: 0,
      lateDays: 0,
      totalLateMinutes: 0,
      totalEarlyEntryMinutes: 0,
      totalEarlyLeaveMinutes: 0,
      totalDiscountMinutes: 0,
      overtimeDays: 0,
      totalOvertimeMinutes: 0,
    };

    existing.daysWorked += 1;
    if (r.lateMinutes > 0) {
      existing.lateDays += 1;
      existing.totalLateMinutes += r.lateMinutes;
    }
    if ((r.earlyEntryMinutes || 0) > 0) {
      existing.totalEarlyEntryMinutes += r.earlyEntryMinutes;
    }
    if (r.earlyLeaveMinutes > 0) {
      existing.totalEarlyLeaveMinutes += r.earlyLeaveMinutes;
    }
    existing.totalDiscountMinutes =
      existing.totalLateMinutes + existing.totalEarlyLeaveMinutes;

    if (r.overtimeMinutes > 0) {
      existing.overtimeDays += 1;
      existing.totalOvertimeMinutes += r.overtimeMinutes;
    }

    map.set(r.workerId, existing);
  }

  return Array.from(map.values()).sort((a, b) =>
    a.workerName.localeCompare(b.workerName)
  );
}
