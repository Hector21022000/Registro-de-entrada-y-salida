import * as XLSX from 'xlsx';
import type { AttendanceRecord, ScheduleRule } from '../types/attendance';
import { buildPayrollSummaries, calcWorkedMinutes, formatMinutesToHHMM } from './timeCalculations';

function normalizeKey(k: string): string {
  return k
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function parseExcelTime(val: unknown): string {
  if (val === null || val === undefined || val === '') return '08:30';
  if (typeof val === 'number') {
    // Formato de hora decimal tipo 9 -> 09:00, 16.5 -> 16:30 (usado en VILLA - UPC)
    if (val >= 1 && val <= 24) {
      const h = Math.floor(val);
      const m = Math.round((val - h) * 60);
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
    // Excel serial fractional day (0.0 to 1.0)
    const frac = val % 1;
    const totalMinutes = Math.round(frac * 24 * 60);
    const h = Math.floor(totalMinutes / 60) % 24;
    const m = totalMinutes % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  const str = String(val).trim();
  // Cadena decimal como "16.5" o "9"
  if (/^\d{1,2}(\.\d+)?$/.test(str)) {
    const num = parseFloat(str);
    const h = Math.floor(num);
    const m = Math.round((num - h) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  const match = str.match(/^(\d{1,2}):(\d{2})/);
  if (match) {
    return `${match[1].padStart(2, '0')}:${match[2]}`;
  }
  return str;
}

function parseExcelDateOrDay(val: unknown): string {
  if (val === null || val === undefined || val === '') return 'todos';
  if (typeof val === 'number' && val > 20000) {
    // Excel serial date
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  return String(val).trim();
}

/**
 * Descarga una plantilla Excel de horarios lista para llenar por RRHH.
 */
export function downloadScheduleTemplate(): void {
  const sampleRows = [
    {
      ID_Trabajador: '1001',
      Nombre_Completo: 'Carlos Mendoza',
      Cargo_Area: 'Operaciones',
      Dia_o_Fecha: 'Lunes a Viernes',
      Hora_Ingreso: '08:30',
      Hora_Salida: '17:30',
      Tolerancia_Min: 5,
    },
    {
      ID_Trabajador: '1002',
      Nombre_Completo: 'Lucia Fernandez',
      Cargo_Area: 'Administración',
      Dia_o_Fecha: 'Lunes a Viernes',
      Hora_Ingreso: '09:00',
      Hora_Salida: '18:00',
      Tolerancia_Min: 5,
    },
    {
      ID_Trabajador: '1003',
      Nombre_Completo: 'Jorge Paredes',
      Cargo_Area: 'Soporte Técnico',
      Dia_o_Fecha: 'Todos',
      Hora_Ingreso: '08:00',
      Hora_Salida: '17:00',
      Tolerancia_Min: 10,
    },
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  ws['!cols'] = [
    { wch: 15 },
    { wch: 26 },
    { wch: 20 },
    { wch: 18 },
    { wch: 14 },
    { wch: 14 },
    { wch: 16 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Horarios');
  XLSX.writeFile(wb, 'Plantilla_Horarios_FaceID.xlsx');
}

/**
 * Lee un Excel de horarios de forma flexible:
 * - Soporta el formato matriz semanal (ej. VILLA - UPC: APELLIDOS Y NOMBRES + LUNES..DOMINGO)
 * - Y el formato tabular estándar (ID, Nombre, Día/Fecha, Hora Ingreso, Hora Salida)
 */
export async function parseScheduleExcel(file: File): Promise<ScheduleRule[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const firstSheet = wb.SheetNames[0];
  const ws = wb.Sheets[firstSheet];

  // 1. Detectar formato matriz semanal (fila con APELLIDOS Y NOMBRES + días)
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
  const headerRowIdx = matrix.findIndex((row) =>
    row.some((cell) => normalizeKey(String(cell)).includes('apellidosynombres'))
  );

  if (headerRowIdx >= 0) {
    const headerRow = matrix[headerRowIdx];
    const dayColumns: { colIdx: number; dayName: string }[] = [];
    const weekDays = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];

    headerRow.forEach((cell, colIdx) => {
      const norm = normalizeKey(String(cell));
      const matchedDay = weekDays.find((d) => norm.includes(d));
      if (matchedDay) {
        dayColumns.push({ colIdx, dayName: String(cell).trim() });
      }
    });

    const rules: ScheduleRule[] = [];
    let currentRole = 'General';
    const areaHeaders = ['jefesdetienda', 'caja', 'itamaes', 'cocineros', 'armadores'];

    for (let r = headerRowIdx + 1; r < matrix.length; r++) {
      const row = matrix[r];
      const nameRaw = String(row[0] || '').trim();
      if (!nameRaw) continue;

      const normName = normalizeKey(nameRaw);
      if (
        normName.includes('elpersonaldebe') ||
        normName.includes('elpedidose') ||
        normName.includes('cualquierincidente') ||
        normName.includes('elhorariodetodo') ||
        normName === 'descanso'
      ) {
        break;
      }

      if (areaHeaders.some((a) => normName.includes(a))) {
        currentRole = nameRaw;
        continue;
      }

      const workerId = nameRaw
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '-')
        .replace(/^-|-$/g, '');

      for (const { colIdx, dayName } of dayColumns) {
        const entryRaw = row[colIdx];
        const exitRaw = row[colIdx + 1];
        if (
          entryRaw !== '' &&
          entryRaw !== null &&
          entryRaw !== undefined &&
          exitRaw !== '' &&
          exitRaw !== null &&
          exitRaw !== undefined
        ) {
          rules.push({
            id: `${workerId}-${dayName}`,
            workerId,
            workerName: nameRaw,
            role: currentRole,
            dayOrDate: dayName,
            entryTime: parseExcelTime(entryRaw),
            exitTime: parseExcelTime(exitRaw),
            toleranceMinutes: 5,
          });
        }
      }
    }

    if (rules.length > 0) return rules;
  }

  // 2. Formato tabular estándar
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });

  const rules: ScheduleRule[] = [];

  rawRows.forEach((row, idx) => {
    const normalizedEntries = Object.entries(row).map(([k, v]) => [normalizeKey(k), v] as const);
    const getVal = (candidates: string[]) => {
      for (const c of candidates) {
        const found = normalizedEntries.find(([k]) => k.includes(c));
        if (found && String(found[1]).trim() !== '') return found[1];
      }
      return '';
    };

    const workerId = String(
      getVal(['idtrabajador', 'dni', 'codigo', 'documento', 'id', 'cedula']) || `EMP-${idx + 1}`
    ).trim();
    const workerName = String(
      getVal(['nombre', 'trabajador', 'empleado', 'colaborador', 'persona'])
    ).trim();

    if (!workerName) return;

    const role = String(getVal(['cargo', 'area', 'puesto', 'departamento']) || 'General').trim();
    const dayOrDate = parseExcelDateOrDay(getVal(['dia', 'fecha', 'jornada', 'turno']));
    const entryTime = parseExcelTime(getVal(['ingreso', 'entrada', 'inicio']));
    const exitTime = parseExcelTime(getVal(['salida', 'fin', 'termino']));
    const toleranceRaw = getVal(['tolerancia', 'margen']);
    const toleranceMinutes = Number.isFinite(Number(toleranceRaw)) && toleranceRaw !== ''
      ? Math.max(0, Number(toleranceRaw))
      : 5;

    rules.push({
      id: `${workerId}-${dayOrDate}-${idx}`,
      workerId,
      workerName,
      role,
      dayOrDate,
      entryTime,
      exitTime,
      toleranceMinutes,
    });
  });

  return rules;
}

/**
 * Excel 1: Registro Diario Estructurado de Asistencia (Ingreso, Salida, Tardanzas y Extras)
 */
export function exportDailyAttendanceExcel(records: AttendanceRecord[]): void {
  const rows = records.map((r) => {
    const workedMins = calcWorkedMinutes(r.checkInTime, r.checkOutTime);
    return {
      Fecha: r.date,
      ID_Trabajador: r.workerId,
      Trabajador: r.workerName,
      Area_Cargo: r.role,
      Horario_Ingreso: r.scheduledEntry,
      Horario_Salida: r.scheduledExit,
      Tolerancia_Min: r.toleranceMinutes,
      Marcado_Ingreso: r.checkInTime || '--:--:--',
      Marcado_Salida: r.checkOutTime || 'Pendiente',
      Estado_Ingreso: r.status,
      Ingreso_Antes_Min: r.earlyEntryMinutes || 0,
      Ingreso_Antes_HH_MM: formatMinutesToHHMM(r.earlyEntryMinutes || 0),
      Tardanza_Minutos: r.lateMinutes,
      Tardanza_HH_MM: formatMinutesToHHMM(r.lateMinutes),
      Salida_Anticipada_Min: r.earlyLeaveMinutes,
      Salida_Anticipada_HH_MM: formatMinutesToHHMM(r.earlyLeaveMinutes),
      Horas_Extras_Min: r.overtimeMinutes,
      Horas_Extras_HH_MM: formatMinutesToHHMM(r.overtimeMinutes),
      Horas_Reales_Trabajadas: workedMins > 0 ? formatMinutesToHHMM(workedMins) : '--',
      Similitud_FaceID: `${r.confidence}%`,
    };
  });

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 12 }, { wch: 14 }, { wch: 24 }, { wch: 18 },
    { wch: 15 }, { wch: 15 }, { wch: 14 }, { wch: 16 },
    { wch: 16 }, { wch: 15 }, { wch: 16 }, { wch: 18 },
    { wch: 16 }, { wch: 16 }, { wch: 20 }, { wch: 20 },
    { wch: 16 }, { wch: 18 }, { wch: 22 }, { wch: 15 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Registro_Diario');
  XLSX.writeFile(wb, `Asistencia_Diaria_FaceID_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

/**
 * Excel 2: Reporte Estructurado de Descuentos por Tardanzas y Horas Extras por Trabajador
 */
export function exportPayrollExtrasAndTardinessExcel(records: AttendanceRecord[]): void {
  const summaries = buildPayrollSummaries(records);

  const tardinessRows = summaries.map((s) => ({
    ID_Trabajador: s.workerId,
    Trabajador: s.workerName,
    Area_Cargo: s.role,
    Dias_Asistidos: s.daysWorked,
    Dias_Con_Tardanza: s.lateDays,
    Minutos_Tardanza: s.totalLateMinutes,
    Minutos_Salida_Anticipada: s.totalEarlyLeaveMinutes,
    Total_Minutos_A_Descontar: s.totalDiscountMinutes,
    Total_Horas_Debidas_Descuento: formatMinutesToHHMM(s.totalDiscountMinutes),
  }));

  const overtimeRows = summaries.map((s) => ({
    ID_Trabajador: s.workerId,
    Trabajador: s.workerName,
    Area_Cargo: s.role,
    Ingreso_Anticipado_HH_MM: formatMinutesToHHMM(s.totalEarlyEntryMinutes),
    Dias_Con_Horas_Extras: s.overtimeDays,
    Total_Minutos_Extras: s.totalOvertimeMinutes,
    Total_Horas_Extras: formatMinutesToHHMM(s.totalOvertimeMinutes),
  }));

  const wb = XLSX.utils.book_new();
  const wsTardiness = XLSX.utils.json_to_sheet(tardinessRows);
  wsTardiness['!cols'] = [
    { wch: 15 }, { wch: 25 }, { wch: 18 }, { wch: 15 },
    { wch: 18 }, { wch: 18 }, { wch: 24 }, { wch: 24 }, { wch: 26 },
  ];

  const wsOvertime = XLSX.utils.json_to_sheet(overtimeRows);
  wsOvertime['!cols'] = [
    { wch: 15 }, { wch: 25 }, { wch: 18 }, { wch: 22 }, { wch: 20 }, { wch: 20 },
  ];

  XLSX.utils.book_append_sheet(wb, wsTardiness, 'Tardanzas_Descuento');
  XLSX.utils.book_append_sheet(wb, wsOvertime, 'Horas_Extras');
  XLSX.writeFile(wb, `Resumen_Descuentos_y_Extras_${new Date().toISOString().slice(0, 10)}.xlsx`);
}
