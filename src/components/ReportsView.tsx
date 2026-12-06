import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Clock,
  Download,
  FileSpreadsheet,
  Search,
  Timer,
} from 'lucide-react';
import type { AttendanceRecord } from '../types/attendance';
import {
  exportDailyAttendanceExcel,
  exportPayrollExtrasAndTardinessExcel,
} from '../utils/excelService';
import {
  buildPayrollSummaries,
  formatMinutesToHHMM,
} from '../utils/timeCalculations';

interface ReportsViewProps {
  records: AttendanceRecord[];
}

export const ReportsView: React.FC<ReportsViewProps> = ({ records }) => {
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'diario' | 'planilla'>('diario');

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return records;
    return records.filter(
      (r) =>
        r.workerName.toLowerCase().includes(q) ||
        r.workerId.toLowerCase().includes(q) ||
        r.date.includes(q)
    );
  }, [records, search]);

  const summaries = useMemo(
    () => buildPayrollSummaries(filteredRecords),
    [filteredRecords]
  );

  const totalLateMins = filteredRecords.reduce((acc, r) => acc + r.lateMinutes, 0);
  const totalOvertimeMins = filteredRecords.reduce(
    (acc, r) => acc + r.overtimeMinutes,
    0
  );

  return (
    <div className="space-y-5">
      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white/75 backdrop-blur-md border border-white/60 rounded-2xl p-4 shadow">
          <div className="text-xs font-bold text-slate-500 uppercase">
            Registros Totales
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1">
            {filteredRecords.length}
          </div>
        </div>
        <div className="bg-rose-50/90 border border-rose-200 rounded-2xl p-4 shadow">
          <div className="text-xs font-bold text-rose-700 uppercase flex items-center gap-1">
            <AlertCircle className="w-3.5 h-3.5" />
            Tardanzas Acumuladas (Descuento)
          </div>
          <div className="text-2xl font-black text-rose-900 mt-1">
            {formatMinutesToHHMM(totalLateMins)}
          </div>
        </div>
        <div className="bg-indigo-50/90 border border-indigo-200 rounded-2xl p-4 shadow">
          <div className="text-xs font-bold text-indigo-700 uppercase flex items-center gap-1">
            <Timer className="w-3.5 h-3.5" />
            Horas Extras Acumuladas
          </div>
          <div className="text-2xl font-black text-indigo-900 mt-1">
            {formatMinutesToHHMM(totalOvertimeMins)}
          </div>
        </div>
      </div>

      {/* Barra de Descargas Excel y Búsqueda */}
      <div className="bg-white/75 backdrop-blur-md border border-white/60 rounded-3xl p-4 sm:p-5 shadow-lg space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar por nombre, ID o fecha (YYYY-MM-DD)..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={filteredRecords.length === 0}
              onClick={() => exportDailyAttendanceExcel(filteredRecords)}
              className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs px-4 py-2.5 rounded-xl shadow cursor-pointer transition"
            >
              <Download className="w-4 h-4" />
              Excel 1: Asistencia Diaria
            </button>

            <button
              type="button"
              disabled={filteredRecords.length === 0}
              onClick={() => exportPayrollExtrasAndTardinessExcel(filteredRecords)}
              className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-xs px-4 py-2.5 rounded-xl shadow cursor-pointer transition"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Excel 2: Tardanzas (Descuento) y Horas Extras
            </button>
          </div>
        </div>

        {/* Selector de Vista */}
        <div className="flex gap-2 border-b border-slate-200 pb-3">
          <button
            type="button"
            onClick={() => setTab('diario')}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition ${
              tab === 'diario'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Registro Diario ({filteredRecords.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('planilla')}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition ${
              tab === 'planilla'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Resumen Planilla: Descuentos y Extras ({summaries.length})
          </button>
        </div>

        {filteredRecords.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400">
            <Clock className="w-8 h-8 mx-auto mb-2 opacity-40" />
            No hay registros de asistencia todavía.
          </div>
        ) : tab === 'diario' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-xs uppercase">
                  <th className="py-2.5 px-3">Fecha</th>
                  <th className="py-2.5 px-3">Trabajador</th>
                  <th className="py-2.5 px-3">Horario</th>
                  <th className="py-2.5 px-3">Ingreso</th>
                  <th className="py-2.5 px-3">Salida</th>
                  <th className="py-2.5 px-3">Llegó Antes</th>
                  <th className="py-2.5 px-3">Tardanza (Debe)</th>
                  <th className="py-2.5 px-3">Horas Extras</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRecords.map((r) => (
                  <tr key={r.id} className="hover:bg-white/60">
                    <td className="py-2.5 px-3 font-mono text-xs">{r.date}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-slate-900">{r.workerName}</div>
                      <div className="text-[11px] text-slate-500">ID: {r.workerId}</div>
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-600">
                      {r.scheduledEntry} - {r.scheduledExit}
                    </td>
                    <td className="py-2.5 px-3 font-bold text-emerald-700">
                      {r.checkInTime || '--:--'}
                    </td>
                    <td className="py-2.5 px-3 font-bold text-sky-700">
                      {r.checkOutTime || 'Pendiente'}
                    </td>
                    <td className="py-2.5 px-3">
                      {(r.earlyEntryMinutes || 0) > 0 ? (
                        <span className="bg-emerald-100 text-emerald-800 font-bold text-xs px-2 py-0.5 rounded-lg">
                          +{r.earlyEntryMinutes}m ({formatMinutesToHHMM(r.earlyEntryMinutes)})
                        </span>
                      ) : (
                        <span className="text-slate-400 text-xs">0m</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      {r.lateMinutes > 0 ? (
                        <span className="bg-rose-100 text-rose-800 font-bold text-xs px-2 py-0.5 rounded-lg">
                          {r.lateMinutes}m ({formatMinutesToHHMM(r.lateMinutes)})
                        </span>
                      ) : (
                        <span className="text-emerald-600 font-semibold text-xs">0m</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      {r.overtimeMinutes > 0 ? (
                        <span className="bg-indigo-100 text-indigo-800 font-bold text-xs px-2 py-0.5 rounded-lg">
                          +{r.overtimeMinutes}m ({formatMinutesToHHMM(r.overtimeMinutes)})
                        </span>
                      ) : (
                        <span className="text-slate-400 text-xs">0m</span>
                      )}
                    </td>
                  </tr>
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
                  <th className="py-2.5 px-3">Días</th>
                  <th className="py-2.5 px-3">Días Tarde</th>
                  <th className="py-2.5 px-3">Total a Descontar</th>
                  <th className="py-2.5 px-3">Total Horas Extras</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summaries.map((s) => (
                  <tr key={s.workerId} className="hover:bg-white/60">
                    <td className="py-2.5 px-3 font-mono text-xs">{s.workerId}</td>
                    <td className="py-2.5 px-3 font-bold text-slate-900">
                      {s.workerName}
                    </td>
                    <td className="py-2.5 px-3">{s.daysWorked}</td>
                    <td className="py-2.5 px-3">{s.lateDays}</td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`font-bold text-xs px-2.5 py-1 rounded-lg ${
                          s.totalDiscountMinutes > 0
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {formatMinutesToHHMM(s.totalDiscountMinutes)}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`font-bold text-xs px-2.5 py-1 rounded-lg ${
                          s.totalOvertimeMinutes > 0
                            ? 'bg-indigo-100 text-indigo-800'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        +{formatMinutesToHHMM(s.totalOvertimeMinutes)}
                      </span>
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
