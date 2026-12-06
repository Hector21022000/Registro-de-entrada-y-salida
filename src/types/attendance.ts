export interface WorkerProfile {
  id: string; // DNI / Código único del trabajador
  name: string;
  role: string; // Cargo o Área
  photoDataUrl?: string; // Foto base64 para mostrar en UI
  faceDescriptor?: number[]; // Vector biométrico 128D de face-api
  createdAt: string;
}

export interface ScheduleRule {
  id: string;
  workerId: string;
  workerName: string;
  role: string;
  /** Puede ser fecha YYYY-MM-DD, día de semana ('lunes'..'domingo') o 'todos' */
  dayOrDate: string;
  entryTime: string; // HH:mm
  exitTime: string; // HH:mm
  toleranceMinutes: number;
}

export type AttendanceStatus = 'A TIEMPO' | 'TARDANZA' | 'SIN HORARIO';

export interface AttendanceRecord {
  id: string;
  date: string; // YYYY-MM-DD
  workerId: string;
  workerName: string;
  role: string;
  scheduledEntry: string; // HH:mm o '--:--'
  scheduledExit: string; // HH:mm o '--:--'
  toleranceMinutes: number;
  checkInTime?: string; // HH:mm:ss
  checkOutTime?: string; // HH:mm:ss
  status: AttendanceStatus;
  lateMinutes: number; // Minutos de tardanza (deuda)
  earlyEntryMinutes: number; // Minutos que ingresó antes de su hora
  earlyLeaveMinutes: number; // Minutos que salió antes de su hora
  overtimeMinutes: number; // Minutos de horas extras
  confidence: number; // Porcentaje de similitud FaceID (0-100)
  photoSnapshot?: string;
}

export interface WorkerPayrollSummary {
  workerId: string;
  workerName: string;
  role: string;
  daysWorked: number;
  lateDays: number;
  totalLateMinutes: number;
  totalEarlyEntryMinutes: number;
  totalEarlyLeaveMinutes: number;
  totalDiscountMinutes: number;
  overtimeDays: number;
  totalOvertimeMinutes: number;
}
