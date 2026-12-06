import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  CalendarClock,
  DownloadCloud,
  ScanFace,
  Users,
} from 'lucide-react';
import { FaceCheckInView } from './components/FaceCheckInView';
import { WorkersManagerView } from './components/WorkersManagerView';
import { SchedulesView } from './components/SchedulesView';
import { ReportsView } from './components/ReportsView';
import type {
  AttendanceRecord,
  ScheduleRule,
  WorkerProfile,
} from './types/attendance';
import {
  exportFullBackupJson,
  loadRecords,
  loadSchedules,
  loadWorkers,
  saveRecords,
  saveSchedules,
  saveWorkers,
} from './utils/storageService';
import { extractFaceDescriptorFromFile } from './utils/faceEngine';

type ActiveSection = 'faceid' | 'personal' | 'horarios' | 'reportes';

export function App() {
  const [section, setSection] = useState<ActiveSection>('faceid');
  const [workers, setWorkers] = useState<WorkerProfile[]>(() => loadWorkers());
  const [schedules, setSchedules] = useState<ScheduleRule[]>(() => loadSchedules());
  const [records, setRecords] = useState<AttendanceRecord[]>(() => loadRecords());

  useEffect(() => saveWorkers(workers), [workers]);
  useEffect(() => saveSchedules(schedules), [schedules]);
  useEffect(() => saveRecords(records), [records]);

  const autoEnrollStartedRef = useRef(false);

  // Auto-generar descriptores FaceID una sola vez para las fotos precargadas pendientes
  useEffect(() => {
    if (autoEnrollStartedRef.current) return;
    const pending = workers.filter(
      (w) => w.photoDataUrl && (!w.faceDescriptor || w.faceDescriptor.length !== 128)
    );
    if (pending.length === 0) return;

    autoEnrollStartedRef.current = true;
    let cancelled = false;

    (async () => {
      for (const w of pending) {
        if (cancelled || !w.photoDataUrl) break;
        try {
          const res = await extractFaceDescriptorFromFile(w.photoDataUrl);
          if (res && !cancelled) {
            setWorkers((prev) =>
              prev.map((item) =>
                item.id === w.id
                  ? {
                      ...item,
                      faceDescriptor: res.descriptor,
                      photoDataUrl: item.photoDataUrl?.startsWith('data:')
                        ? item.photoDataUrl
                        : res.photoDataUrl,
                    }
                  : item
              )
            );
          }
          // Ceder un frame al navegador para mantener la UI fluida
          await new Promise((r) => setTimeout(r, 30));
        } catch {
          // Continuar con el siguiente trabajador si una foto falla
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleUpsertWorker = (worker: WorkerProfile) => {
    setWorkers((prev) => {
      const idx = prev.findIndex(
        (w) => w.id.toLowerCase() === worker.id.toLowerCase()
      );
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = worker;
        return copy;
      }
      return [...prev, worker];
    });
  };

  const handleDeleteWorker = (workerId: string) => {
    setWorkers((prev) => prev.filter((w) => w.id !== workerId));
  };

  const handleImportSchedules = (rules: ScheduleRule[]) => {
    setSchedules(rules);
    // Sincronizar automáticamente trabajadores del Excel que aún no existan
    setWorkers((prev) => {
      const next = [...prev];
      for (const rule of rules) {
        const exists = next.some(
          (w) => w.id.toLowerCase() === rule.workerId.toLowerCase()
        );
        if (!exists) {
          next.push({
            id: rule.workerId,
            name: rule.workerName,
            role: rule.role,
            createdAt: new Date().toISOString(),
          });
        }
      }
      return next;
    });
  };

  const handleRecordAttendance = (record: AttendanceRecord) => {
    setRecords((prev) => {
      const idx = prev.findIndex((r) => r.id === record.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = record;
        return copy;
      }
      return [record, ...prev];
    });
  };

  const navItems: { id: ActiveSection; label: string; icon: React.ReactNode }[] = [
    { id: 'faceid', label: 'Marcar FaceID', icon: <ScanFace className="w-4 h-4" /> },
    { id: 'horarios', label: 'Horarios Excel', icon: <CalendarClock className="w-4 h-4" /> },
    { id: 'personal', label: 'Personal y Fotos', icon: <Users className="w-4 h-4" /> },
    { id: 'reportes', label: 'Reportes / Extras', icon: <BarChart3 className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-dvh flex flex-col pb-24 sm:pb-10">
      {/* Header Corporativo MR. SUSHI */}
      <header className="sticky top-0 z-30 bg-white/85 backdrop-blur-xl border-b border-stone-200/80 shadow-[0_1px_12px_rgba(17,19,24,0.04)]">
        <div className="max-w-6xl mx-auto px-4 py-2.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-white border border-stone-200 shadow-sm overflow-hidden flex items-center justify-center shrink-0 p-0.5">
              <img
                src="/mr-sushi-logo.jpg"
                alt="MR. SUSHI"
                className="w-full h-full object-contain rounded-lg"
              />
            </div>
            <div>
              <h1 className="font-black text-slate-950 text-sm sm:text-base leading-tight tracking-tight">
                Registro de entrada y salida
              </h1>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-red-600" />
                <p className="text-[11px] text-slate-500 font-bold tracking-wide uppercase">
                  MR. SUSHI • VILLA - UPC
                </p>
              </div>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-1 bg-stone-100/90 p-1 rounded-2xl border border-stone-200/70">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  section === item.id
                    ? 'bg-slate-950 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-950 hover:bg-white/70'
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => exportFullBackupJson(workers, schedules, records)}
            title="Respaldar datos JSON"
            className="inline-flex items-center gap-1.5 bg-white hover:bg-stone-100 text-slate-700 border border-stone-200 font-bold text-xs px-3.5 py-2 rounded-xl shadow-2xs cursor-pointer transition"
          >
            <DownloadCloud className="w-4 h-4 text-red-600" />
            <span className="hidden sm:inline">Respaldo</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-6">
        {section === 'faceid' && (
          <FaceCheckInView
            workers={workers}
            schedules={schedules}
            records={records}
            onRecordAttendance={handleRecordAttendance}
          />
        )}
        {section === 'horarios' && (
          <SchedulesView
            schedules={schedules}
            onImportSchedules={handleImportSchedules}
            onClearSchedules={() => setSchedules([])}
          />
        )}
        {section === 'personal' && (
          <WorkersManagerView
            workers={workers}
            onUpsertWorker={handleUpsertWorker}
            onDeleteWorker={handleDeleteWorker}
          />
        )}
        {section === 'reportes' && <ReportsView records={records} />}
      </main>

      {/* Bottom Navigation (Móvil iPhone / Android) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-xl border-t border-stone-200 px-2 py-1.5 flex items-center justify-around shadow-[0_-4px_20px_rgba(0,0,0,0.05)]">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSection(item.id)}
            className={`flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-xl text-[10px] font-extrabold transition ${
              section === item.id
                ? 'text-red-600 bg-red-50'
                : 'text-slate-500'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

export default App;
