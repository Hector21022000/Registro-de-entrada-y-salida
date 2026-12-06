import type { AttendanceRecord, ScheduleRule, WorkerProfile } from '../types/attendance';
import {
  INITIAL_SCHEDULES_VILLA_UPC,
  INITIAL_WORKERS_VILLA_UPC,
} from '../data/initialStoreData';

const STORAGE_KEYS = {
  WORKERS: 'faceid_workers_v1',
  SCHEDULES: 'faceid_schedules_v1',
  RECORDS: 'faceid_attendance_v1',
};

export function loadWorkers(): WorkerProfile[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.WORKERS);
    if (!raw) return INITIAL_WORKERS_VILLA_UPC;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : INITIAL_WORKERS_VILLA_UPC;
  } catch {
    return INITIAL_WORKERS_VILLA_UPC;
  }
}

export function saveWorkers(workers: WorkerProfile[]): void {
  localStorage.setItem(STORAGE_KEYS.WORKERS, JSON.stringify(workers));
}

export function loadSchedules(): ScheduleRule[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SCHEDULES);
    if (!raw) return INITIAL_SCHEDULES_VILLA_UPC;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : INITIAL_SCHEDULES_VILLA_UPC;
  } catch {
    return INITIAL_SCHEDULES_VILLA_UPC;
  }
}

export function saveSchedules(schedules: ScheduleRule[]): void {
  localStorage.setItem(STORAGE_KEYS.SCHEDULES, JSON.stringify(schedules));
}

export function loadRecords(): AttendanceRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.RECORDS);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveRecords(records: AttendanceRecord[]): void {
  localStorage.setItem(STORAGE_KEYS.RECORDS, JSON.stringify(records));
}

export function exportFullBackupJson(
  workers: WorkerProfile[],
  schedules: ScheduleRule[],
  records: AttendanceRecord[]
): void {
  const payload = {
    exportedAt: new Date().toISOString(),
    workers,
    schedules,
    records,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Respaldo_AsistenciaFaceID_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
