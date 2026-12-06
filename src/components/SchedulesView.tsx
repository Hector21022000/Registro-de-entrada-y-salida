import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  Download,
  FileSpreadsheet,
  LayoutGrid,
  List,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ScheduleRule } from '../types/attendance';
import { downloadScheduleTemplate, parseScheduleExcel } from '../utils/excelService';
import { timeToMinutes } from '../utils/timeCalculations';

interface SchedulesViewProps {
  schedules: ScheduleRule[];
  onImportSchedules: (rules: ScheduleRule[]) => void;
  onClearSchedules: () => void;
}

const WEEK_DAYS = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
];

function normalizeDay(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function formatHourShort(hhmm: string): string {
  const [h, m] = hhmm.split(':');
  if (!m || m === '00') return String(parseInt(h, 10));
  return `${parseInt(h, 10)}:${m}`;
}

function calcShiftHours(entry: string, exit: string): number {
  const diff = (timeToMinutes(exit) - timeToMinutes(entry)) / 60;
  return diff > 0 ? Math.round(diff * 10) / 10 : 0;
}

export const SchedulesView: React.FC<SchedulesViewProps> = ({
  schedules,
  onImportSchedules,
  onClearSchedules,
}) => {
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'matriz' | 'lista'>('matriz');

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setImportMsg(null);
    try {
      const parsed = await parseScheduleExcel(file);
      if (parsed.length === 0) {
        setErrorMsg(
          'No se encontraron filas válidas. Verifica que tu Excel tenga columnas como Nombre, Hora Ingreso y Hora Salida.'
        );
        return;
      }
      onImportSchedules(parsed);
      setImportMsg(
        `✅ Se importaron ${parsed.length} turnos correctamente. Los trabajadores nuevos se agregaron en Personal y Fotos.`
      );
    } catch {
      setErrorMsg('No se pudo leer el archivo Excel (.xlsx / .csv).');
    } finally {
      e.target.value = '';
    }
  };

  // Agrupar horarios por Área -> Trabajador -> Día (estilo matriz VILLA - UPC)
  const groupedMatrix = useMemo(() => {
    const roleMap = new Map<
      string,
      Map<
        string,
        {
          workerId: string;
          workerName: string;
          days: Record<string, { entry: string; exit: string; hours: number } | undefined>;
          totalHours: number;
        }
      >
    >();

    for (const rule of schedules) {
      const role = rule.role || 'GENERAL';
      if (!roleMap.has(role)) roleMap.set(role, new Map());
      const workersInRole = roleMap.get(role)!;

      if (!workersInRole.has(rule.workerId)) {
        workersInRole.set(rule.workerId, {
          workerId: rule.workerId,
          workerName: rule.workerName,
          days: {},
          totalHours: 0,
        });
      }

      const wEntry = workersInRole.get(rule.workerId)!;
      const normRuleDay = normalizeDay(rule.dayOrDate);
      const matchedDay = WEEK_DAYS.find((d) => normRuleDay.includes(normalizeDay(d)));

      if (matchedDay) {
        const hrs = calcShiftHours(rule.entryTime, rule.exitTime);
        wEntry.days[matchedDay] = {
          entry: rule.entryTime,
          exit: rule.exitTime,
          hours: hrs,
        };
        wEntry.totalHours = Math.round((wEntry.totalHours + hrs) * 10) / 10;
      }
    }

    return Array.from(roleMap.entries()).map(([role, workersMap]) => ({
      role,
      workers: Array.from(workersMap.values()),
    }));
  }, [schedules]);

  return (
    <div className="space-y-5">
      {/* Cabecera de Importación */}
      <div className="bg-white border border-stone-200/80 rounded-3xl p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-extrabold text-slate-900 text-base sm:text-lg flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-red-600" />
              Horario Semanal de Trabajo (Excel MR. SUSHI)
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Compatible directamente con tu hoja semanal <strong className="text-slate-800">VILLA - UPC</strong> (Áreas, Lunes a Domingo y horas decimales como 16.5).
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={downloadScheduleTemplate}
              className="inline-flex items-center gap-1.5 bg-stone-100 hover:bg-stone-200 text-slate-800 font-bold text-xs px-3.5 py-2.5 rounded-xl transition cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Plantilla Excel
            </button>

            <label className="inline-flex items-center gap-1.5 bg-red-600 hover:bg-red-700 text-white font-bold text-xs px-4 py-2.5 rounded-xl shadow cursor-pointer transition">
              <Upload className="w-4 h-4" />
              Subir Excel de Horarios
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {importMsg && (
          <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs sm:text-sm font-bold p-3 rounded-xl">
            {importMsg}
          </div>
        )}
        {errorMsg && (
          <div className="bg-rose-50 border border-rose-300 text-rose-900 text-xs sm:text-sm font-bold p-3 rounded-xl">
            {errorMsg}
          </div>
        )}
      </div>

      {/* Tabla Matriz Semanal / Lista */}
      <div className="bg-white border border-stone-200/80 rounded-3xl p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="font-extrabold text-slate-900 flex items-center gap-2 text-sm sm:text-base">
            <CalendarClock className="w-5 h-5 text-red-600" />
            Cuadro de Horarios ({schedules.length} turnos)
          </h3>

          <div className="flex items-center gap-2">
            <div className="inline-flex bg-stone-100 p-1 rounded-xl border border-stone-200">
              <button
                type="button"
                onClick={() => setViewMode('matriz')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                  viewMode === 'matriz'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                Matriz Excel
              </button>
              <button
                type="button"
                onClick={() => setViewMode('lista')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                  viewMode === 'lista'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                Lista
              </button>
            </div>

            {schedules.length > 0 && (
              <button
                type="button"
                onClick={onClearSchedules}
                className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 hover:text-rose-700 px-2 py-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Limpiar
              </button>
            )}
          </div>
        </div>

        {schedules.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">
            No hay horarios cargados. Sube tu archivo Excel arriba.
          </p>
        ) : viewMode === 'matriz' ? (
          <div className="overflow-x-auto rounded-2xl border border-stone-300">
            <table className="w-full border-collapse text-[11px] sm:text-xs min-w-[980px]">
              <thead>
                <tr className="bg-slate-950 text-white">
                  <th
                    rowSpan={2}
                    className="py-2.5 px-3 text-left font-black border-r border-slate-700 sticky left-0 bg-slate-950 z-10 min-w-[175px]"
                  >
                    APELLIDOS Y NOMBRES
                  </th>
                  {WEEK_DAYS.map((day) => (
                    <th
                      key={day}
                      colSpan={3}
                      className="py-1.5 px-2 text-center font-black uppercase tracking-wider border-r border-slate-700"
                    >
                      {day}
                    </th>
                  ))}
                  <th
                    rowSpan={2}
                    className="py-2.5 px-3 text-center font-black bg-red-700 text-white"
                  >
                    TOTAL
                  </th>
                </tr>
                <tr className="bg-slate-800 text-stone-200 text-[10px]">
                  {WEEK_DAYS.map((day) => (
                    <React.Fragment key={`${day}-sub`}>
                      <th className="py-1 px-1.5 text-center font-bold border-r border-slate-700/70">
                        Ing
                      </th>
                      <th className="py-1 px-1.5 text-center font-bold border-r border-slate-700/70">
                        Sal
                      </th>
                      <th className="py-1 px-1.5 text-center font-bold border-r border-slate-600 bg-slate-900/60">
                        Hrs
                      </th>
                    </React.Fragment>
                  ))}
                </tr>
              </thead>
              <tbody>
                {groupedMatrix.map((group) => (
                  <React.Fragment key={group.role}>
                    <tr className="bg-stone-200/90 border-y border-stone-300">
                      <td
                        colSpan={23}
                        className="py-1.5 px-3 font-black text-slate-900 uppercase tracking-wide text-[11px] sticky left-0 bg-stone-200/95"
                      >
                        {group.role}
                      </td>
                    </tr>
                    {group.workers.map((w) => (
                      <tr
                        key={w.workerId}
                        className="border-b border-stone-200 hover:bg-amber-50/40 transition-colors"
                      >
                        <td className="py-2 px-3 font-bold text-slate-900 border-r border-stone-300 sticky left-0 bg-white z-10 whitespace-nowrap">
                          {w.workerName}
                        </td>
                        {WEEK_DAYS.map((day) => {
                          const slot = w.days[day];
                          if (!slot) {
                            return (
                              <React.Fragment key={`${w.workerId}-${day}`}>
                                <td className="py-2 px-1 text-center text-stone-300 border-r border-stone-200">
                                  -
                                </td>
                                <td className="py-2 px-1 text-center text-stone-300 border-r border-stone-200">
                                  -
                                </td>
                                <td className="py-2 px-1 text-center font-bold text-stone-400 bg-stone-100 border-r border-stone-300">
                                  0*
                                </td>
                              </React.Fragment>
                            );
                          }
                          return (
                            <React.Fragment key={`${w.workerId}-${day}`}>
                              <td className="py-2 px-1.5 text-center font-semibold text-emerald-700 border-r border-stone-200 tabular-nums">
                                {formatHourShort(slot.entry)}
                              </td>
                              <td className="py-2 px-1.5 text-center font-semibold text-sky-700 border-r border-stone-200 tabular-nums">
                                {formatHourShort(slot.exit)}
                              </td>
                              <td className="py-2 px-1.5 text-center font-black text-slate-700 bg-stone-100 border-r border-stone-300 tabular-nums">
                                {slot.hours}*
                              </td>
                            </React.Fragment>
                          );
                        })}
                        <td className="py-2 px-3 text-center font-black text-red-700 bg-red-50/70 tabular-nums">
                          {w.totalHours}*
                        </td>
                      </tr>
                    ))}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-xs uppercase">
                  <th className="py-2.5 px-3">ID</th>
                  <th className="py-2.5 px-3">Trabajador</th>
                  <th className="py-2.5 px-3">Área</th>
                  <th className="py-2.5 px-3">Día / Fecha</th>
                  <th className="py-2.5 px-3">Ingreso</th>
                  <th className="py-2.5 px-3">Salida</th>
                  <th className="py-2.5 px-3">Tolerancia</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {schedules.map((s) => (
                  <tr key={s.id} className="hover:bg-stone-50">
                    <td className="py-2.5 px-3 font-mono text-xs">{s.workerId}</td>
                    <td className="py-2.5 px-3 font-bold text-slate-900">
                      {s.workerName}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">{s.role}</td>
                    <td className="py-2.5 px-3">
                      <span className="bg-red-50 text-red-700 font-bold text-xs px-2 py-0.5 rounded-lg">
                        {s.dayOrDate}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-bold text-emerald-700">
                      {s.entryTime}
                    </td>
                    <td className="py-2.5 px-3 font-bold text-sky-700">
                      {s.exitTime}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {s.toleranceMinutes} min
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
