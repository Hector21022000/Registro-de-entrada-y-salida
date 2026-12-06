import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  LogIn,
  LogOut,
  RefreshCw,
  ScanFace,
  ShieldAlert,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import type { AttendanceRecord, ScheduleRule, WorkerProfile } from '../types/attendance';
import {
  buildFaceMatcher,
  captureVideoSnapshot,
  loadFaceModels,
  matchFaceFromVideo,
} from '../utils/faceEngine';
import {
  playWorkerGreeting,
  unlockAudioPlayback,
} from '../utils/voiceGreeting';
import {
  calculateCheckInMetrics,
  calculateCheckOutMetrics,
  findScheduleForWorker,
  formatMinutesToHHMM,
  getCurrentTimeStr,
  getTodayDateStr,
} from '../utils/timeCalculations';

interface FaceCheckInViewProps {
  workers: WorkerProfile[];
  schedules: ScheduleRule[];
  records: AttendanceRecord[];
  onRecordAttendance: (record: AttendanceRecord) => void;
}

type MarkMode = 'AUTO' | 'ENTRADA' | 'SALIDA';

export const FaceCheckInView: React.FC<FaceCheckInViewProps> = ({
  workers,
  schedules,
  records,
  onRecordAttendance,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [now, setNow] = useState(new Date());
  const [modelsReady, setModelsReady] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [mode, setMode] = useState<MarkMode>('AUTO');
  const [detectedCandidate, setDetectedCandidate] = useState<{
    worker: WorkerProfile;
    confidence: number;
  } | null>(null);
  const [lastMarkedBanner, setLastMarkedBanner] = useState<{
    action: 'INGRESO' | 'SALIDA';
    record: AttendanceRecord;
  } | null>(null);
  const [faceStatusMsg, setFaceStatusMsg] = useState<string>(
    'Activa la cámara para iniciar el reconocimiento FaceID.'
  );
  const [autoRegister, setAutoRegister] = useState(true);
  const scanningRef = useRef(false);
  const lastMarkedAtRef = useRef<Record<string, number>>({});
  const recordsRef = useRef(records);
  const schedulesRef = useRef(schedules);
  const modeRef = useRef(mode);
  const autoRegisterRef = useRef(autoRegister);
  recordsRef.current = records;
  schedulesRef.current = schedules;
  modeRef.current = mode;
  autoRegisterRef.current = autoRegister;
  const cachedMatcher = useMemo(() => buildFaceMatcher(workers), [workers]);

  // Reloj en vivo
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  // Precargar modelos biométricos al abrir
  useEffect(() => {
    loadFaceModels()
      .then(() => setModelsReady(true))
      .catch(() =>
        setCameraError('No se pudieron cargar los modelos de reconocimiento facial.')
      );
  }, []);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
    setDetectedCandidate(null);
  };

  const startCamera = async () => {
    setCameraError(null);
    unlockAudioPlayback();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
      setFaceStatusMsg('Mirando a la cámara... buscando rostro registrado.');
    } catch {
      setCameraError(
        'No se pudo acceder a la cámara. Verifica los permisos en Safari (iPhone), Chrome (Android) o tu navegador.'
      );
    }
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  // Escaneo continuo fluido con pausa adaptativa (sin bloquear el hilo UI)
  useEffect(() => {
    if (!cameraActive || !modelsReady) return;

    let cancelled = false;
    let timerId: number | undefined;

    const runLoop = async () => {
      if (cancelled) return;
      if (!scanningRef.current && videoRef.current) {
        scanningRef.current = true;
        try {
          const res = await matchFaceFromVideo(
            videoRef.current,
            workers,
            cachedMatcher
          );
          if (!cancelled) {
            if (!res.detected) {
              setDetectedCandidate(null);
              setFaceStatusMsg('Ubica tu rostro frente a la cámara...');
            } else if (res.matchedWorker) {
              setDetectedCandidate({
                worker: res.matchedWorker,
                confidence: res.confidence,
              });
              const nowMs = Date.now();
              const lastMs = lastMarkedAtRef.current[res.matchedWorker.id] || 0;
              if (autoRegisterRef.current && nowMs - lastMs > 15000) {
                lastMarkedAtRef.current[res.matchedWorker.id] = nowMs;
                handleConfirmMark(res.matchedWorker, res.confidence);
                setFaceStatusMsg(
                  `✓ ${res.matchedWorker.name} marcado automáticamente (${res.confidence}%)`
                );
              } else {
                setFaceStatusMsg(
                  `Rostro identificado: ${res.matchedWorker.name} (${res.confidence}% similitud)`
                );
              }
            } else {
              setDetectedCandidate(null);
              setFaceStatusMsg(
                workers.some((w) => w.faceDescriptor)
                  ? 'Rostro detectado, pero no coincide con ningún trabajador registrado.'
                  : 'Rostro detectado. Registra primero las fotos de los trabajadores en la pestaña Personal.'
              );
            }
          }
        } catch {
          // Ignorar frame con error transitorio
        } finally {
          scanningRef.current = false;
        }
      }
      if (!cancelled) {
        timerId = window.setTimeout(runLoop, 450);
      }
    };

    timerId = window.setTimeout(runLoop, 250);

    return () => {
      cancelled = true;
      if (timerId !== undefined) clearTimeout(timerId);
    };
  }, [cameraActive, modelsReady, workers, cachedMatcher]);

  const handleConfirmMark = (worker: WorkerProfile, confidence: number) => {
    const todayStr = getTodayDateStr();
    const timeStr = getCurrentTimeStr();
    const schedule = findScheduleForWorker(schedulesRef.current, worker.id, todayStr);
    const existingToday = recordsRef.current.find(
      (r) => r.date === todayStr && r.workerId === worker.id
    );

    const activeMode = modeRef.current;
    let action: 'INGRESO' | 'SALIDA';
    if (activeMode === 'ENTRADA') action = 'INGRESO';
    else if (activeMode === 'SALIDA') action = 'SALIDA';
    else action = existingToday && !existingToday.checkOutTime ? 'SALIDA' : 'INGRESO';

    lastMarkedAtRef.current[worker.id] = Date.now();
    playWorkerGreeting(worker.id, worker.name, action);

    const snapshot = videoRef.current ? captureVideoSnapshot(videoRef.current) : undefined;

    if (action === 'INGRESO') {
      const { status, lateMinutes, earlyEntryMinutes } = calculateCheckInMetrics(
        timeStr,
        schedule?.entryTime,
        schedule?.toleranceMinutes ?? 0
      );

      const newRecord: AttendanceRecord = {
        id: existingToday?.id || `${todayStr}-${worker.id}-${Date.now()}`,
        date: todayStr,
        workerId: worker.id,
        workerName: worker.name,
        role: schedule?.role || worker.role,
        scheduledEntry: schedule?.entryTime || '--:--',
        scheduledExit: schedule?.exitTime || '--:--',
        toleranceMinutes: schedule?.toleranceMinutes ?? 0,
        checkInTime: timeStr,
        checkOutTime: existingToday?.checkOutTime,
        status,
        lateMinutes,
        earlyEntryMinutes,
        earlyLeaveMinutes: existingToday?.earlyLeaveMinutes || 0,
        overtimeMinutes: existingToday?.overtimeMinutes || 0,
        confidence,
        photoSnapshot: snapshot || worker.photoDataUrl,
      };
      onRecordAttendance(newRecord);
      setLastMarkedBanner({ action: 'INGRESO', record: newRecord });
    } else {
      const { earlyLeaveMinutes, overtimeMinutes } = calculateCheckOutMetrics(
        timeStr,
        existingToday?.scheduledExit !== '--:--'
          ? existingToday?.scheduledExit || schedule?.exitTime
          : schedule?.exitTime
      );

      const updatedRecord: AttendanceRecord = existingToday
        ? {
            ...existingToday,
            checkOutTime: timeStr,
            earlyLeaveMinutes,
            overtimeMinutes,
            confidence,
          }
        : {
            id: `${todayStr}-${worker.id}-${Date.now()}`,
            date: todayStr,
            workerId: worker.id,
            workerName: worker.name,
            role: schedule?.role || worker.role,
            scheduledEntry: schedule?.entryTime || '--:--',
            scheduledExit: schedule?.exitTime || '--:--',
            toleranceMinutes: schedule?.toleranceMinutes ?? 0,
            checkOutTime: timeStr,
            status: schedule ? 'A TIEMPO' : 'SIN HORARIO',
            lateMinutes: 0,
            earlyEntryMinutes: 0,
            earlyLeaveMinutes,
            overtimeMinutes,
            confidence,
            photoSnapshot: snapshot || worker.photoDataUrl,
          };

      onRecordAttendance(updatedRecord);
      setLastMarkedBanner({ action: 'SALIDA', record: updatedRecord });
    }
  };

  const todayStr = getTodayDateStr();
  const todayRecords = records.filter((r) => r.date === todayStr);
  const enrolledCount = workers.filter((w) => w.faceDescriptor?.length === 128).length;

  return (
    <div className="space-y-6">
      {/* Cabecera Terminal Biométrica MR. SUSHI */}
      <div className="relative overflow-hidden bg-gradient-to-br from-[#111318] via-[#181b22] to-[#221417] text-white rounded-3xl p-5 sm:p-7 shadow-xl border border-white/10 flex flex-col md:flex-row items-center justify-between gap-5">
        <div className="flex items-center gap-4 text-center sm:text-left">
          <div className="hidden sm:flex w-16 h-16 rounded-2xl bg-white p-1.5 shadow-lg shrink-0 items-center justify-center">
            <img
              src="/mr-sushi-logo.jpg"
              alt="MR. SUSHI"
              className="w-full h-full object-contain rounded-xl"
            />
          </div>
          <div>
            <div className="inline-flex items-center gap-1.5 text-red-400 text-[11px] font-extrabold uppercase tracking-widest mb-1">
              <Sparkles className="w-3.5 h-3.5" />
              MR. SUSHI • Registro de entrada y salida
            </div>
            <div className="text-4xl sm:text-5xl font-black tracking-tight tabular-nums leading-none">
              {now.toLocaleTimeString('es-PE', { hour12: false })}
            </div>
            <div className="text-xs sm:text-sm text-stone-300 capitalize mt-1.5 font-medium">
              {now.toLocaleDateString('es-PE', {
                weekday: 'long',
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setAutoRegister((v) => !v)}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
              autoRegister
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                : 'bg-white/5 text-stone-300 border-white/15'
            }`}
          >
            {autoRegister ? '⚡ Auto-Registro ON' : '✋ Confirmación Manual'}
          </button>

          <div className="flex flex-wrap items-center justify-center gap-1.5 bg-white/5 p-1.5 rounded-2xl border border-white/10">
            {(['AUTO', 'ENTRADA', 'SALIDA'] as MarkMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`px-4 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                  mode === m
                    ? 'bg-red-600 text-white shadow-md shadow-red-600/30'
                    : 'text-stone-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                {m === 'AUTO' ? 'Automático' : m === 'ENTRADA' ? 'Solo Ingreso' : 'Solo Salida'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Área Principal Cámara FaceID + Confirmación */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <div className="lg:col-span-3 bg-white border border-stone-200/80 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
                <ScanFace className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-extrabold text-slate-900 text-sm sm:text-base leading-tight">
                  Verificación Facial en Vivo
                </h2>
                <p className="text-[11px] text-slate-500">
                  Ubica tu rostro dentro del marco para marcar tu turno
                </p>
              </div>
            </div>
            <span
              className={`text-[11px] font-extrabold px-3 py-1 rounded-full border ${
                modelsReady
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}
            >
              {modelsReady ? `Listo (${enrolledCount} rostros)` : 'Cargando IA...'}
            </span>
          </div>

          <div className="relative aspect-[4/3] sm:aspect-video w-full bg-[#0d0f13] rounded-2xl overflow-hidden flex items-center justify-center border border-stone-200 shadow-inner">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className={`w-full h-full object-cover scale-x-[-1] ${
                cameraActive ? 'block' : 'hidden'
              }`}
            />

            {!cameraActive && (
              <div className="text-center p-6 space-y-4">
                <div className="w-16 h-16 mx-auto rounded-2xl bg-red-600/15 border border-red-500/30 flex items-center justify-center text-red-400">
                  <Camera className="w-8 h-8" />
                </div>
                <p className="text-sm text-stone-300 max-w-xs mx-auto leading-relaxed">
                  {cameraError ||
                    'Enciende la cámara para identificar automáticamente al colaborador y registrar su ingreso o salida.'}
                </p>
                <button
                  type="button"
                  onClick={startCamera}
                  disabled={!modelsReady}
                  className="bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white font-extrabold text-sm px-6 py-3 rounded-2xl shadow-lg shadow-red-600/25 transition cursor-pointer active:scale-95"
                >
                  Encender Cámara FaceID
                </button>
              </div>
            )}

            {cameraActive && (
              <>
                {/* Guía visual tipo visor FaceID */}
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div
                    className={`w-44 h-56 sm:w-52 sm:h-64 rounded-[42%] border-[3px] transition-all duration-300 ${
                      detectedCandidate
                        ? 'border-emerald-400 shadow-[0_0_35px_rgba(52,211,153,0.45)] scale-105'
                        : 'border-white/45 border-dashed'
                    }`}
                  />
                </div>

                {/* Barra de estado inferior */}
                <div className="absolute bottom-3 left-3 right-3 bg-black/75 backdrop-blur-md text-white text-xs font-semibold px-4 py-2.5 rounded-xl flex items-center justify-between gap-2 border border-white/10">
                  <span className="truncate">{faceStatusMsg}</span>
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="text-red-400 hover:text-red-300 font-extrabold shrink-0 cursor-pointer"
                  >
                    Apagar
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Tarjeta de trabajador reconocido listo para marcar */}
          {detectedCandidate && (
            <div className="bg-emerald-50 border-2 border-emerald-400 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-md">
              <div className="flex items-center gap-3">
                {detectedCandidate.worker.photoDataUrl ? (
                  <img
                    src={detectedCandidate.worker.photoDataUrl}
                    alt={detectedCandidate.worker.name}
                    className="w-14 h-14 rounded-2xl object-cover border-2 border-emerald-500"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-2xl bg-emerald-200 flex items-center justify-center text-emerald-800 font-black text-xl">
                    {detectedCandidate.worker.name[0]}
                  </div>
                )}
                <div>
                  <div className="text-xs font-bold text-emerald-700 uppercase">
                    Identificado • {detectedCandidate.confidence}% similitud
                  </div>
                  <div className="text-lg font-black text-slate-900">
                    {detectedCandidate.worker.name}
                  </div>
                  <div className="text-xs text-slate-600">
                    ID: {detectedCandidate.worker.id} • {detectedCandidate.worker.role}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  handleConfirmMark(
                    detectedCandidate.worker,
                    detectedCandidate.confidence
                  )
                }
                className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm px-5 py-3.5 rounded-2xl shadow-lg flex items-center justify-center gap-2 transition active:scale-95 cursor-pointer"
              >
                <UserCheck className="w-5 h-5" />
                Registrar Asistencia Ahora
              </button>
            </div>
          )}

          {/* Banner de confirmación tras marcar */}
          {lastMarkedBanner && (
            <div
              className={`rounded-2xl p-4 border-2 flex items-start gap-3 ${
                lastMarkedBanner.record.lateMinutes > 0 &&
                lastMarkedBanner.action === 'INGRESO'
                  ? 'bg-rose-50 border-rose-300 text-rose-950'
                  : 'bg-emerald-50 border-emerald-300 text-emerald-950'
              }`}
            >
              {lastMarkedBanner.record.lateMinutes > 0 &&
              lastMarkedBanner.action === 'INGRESO' ? (
                <ShieldAlert className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
              )}
              <div className="text-xs sm:text-sm space-y-1">
                <div className="font-black">
                  {lastMarkedBanner.action} REGISTRADO —{' '}
                  {lastMarkedBanner.record.workerName}
                </div>
                <div>
                  Hora:{' '}
                  <strong>
                    {lastMarkedBanner.action === 'INGRESO'
                      ? lastMarkedBanner.record.checkInTime
                      : lastMarkedBanner.record.checkOutTime}
                  </strong>{' '}
                  | Horario:{' '}
                  <strong>
                    {lastMarkedBanner.record.scheduledEntry} -{' '}
                    {lastMarkedBanner.record.scheduledExit}
                  </strong>
                </div>
                {lastMarkedBanner.action === 'INGRESO' &&
                  lastMarkedBanner.record.lateMinutes > 0 && (
                    <div className="font-extrabold text-rose-700">
                      ⚠️ Tardanza registrada: debe{' '}
                      {lastMarkedBanner.record.lateMinutes} min (
                      {formatMinutesToHHMM(lastMarkedBanner.record.lateMinutes)})
                    </div>
                  )}
                {lastMarkedBanner.action === 'INGRESO' &&
                  (lastMarkedBanner.record.earlyEntryMinutes || 0) > 0 && (
                    <div className="font-extrabold text-emerald-700">
                      ✅ Llegó antes de su hora:{' '}
                      {lastMarkedBanner.record.earlyEntryMinutes} min (
                      {formatMinutesToHHMM(
                        lastMarkedBanner.record.earlyEntryMinutes
                      )}
                      )
                    </div>
                  )}
                {lastMarkedBanner.action === 'SALIDA' &&
                  lastMarkedBanner.record.overtimeMinutes > 0 && (
                    <div className="font-extrabold text-indigo-700">
                      ⏱️ Horas Extras acumuladas: +
                      {lastMarkedBanner.record.overtimeMinutes} min (
                      {formatMinutesToHHMM(
                        lastMarkedBanner.record.overtimeMinutes
                      )}
                      )
                    </div>
                  )}
                {lastMarkedBanner.action === 'SALIDA' &&
                  lastMarkedBanner.record.earlyLeaveMinutes > 0 && (
                    <div className="font-extrabold text-amber-700">
                      ⚠️ Salida anticipada: -{lastMarkedBanner.record.earlyLeaveMinutes} min (
                      {formatMinutesToHHMM(lastMarkedBanner.record.earlyLeaveMinutes)})
                    </div>
                  )}
              </div>
            </div>
          )}
        </div>

        {/* Panel derecho: Marcaciones de Hoy */}
        <div className="lg:col-span-2 bg-white/75 backdrop-blur-md border border-white/60 rounded-3xl p-4 sm:p-5 shadow-lg flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-2">
              <Clock className="w-4 h-4 text-emerald-600" />
              Marcaciones de Hoy ({todayRecords.length})
            </h3>
            <span className="text-[11px] font-bold text-slate-500">{todayStr}</span>
          </div>

          {todayRecords.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-10 text-slate-400 text-sm">
              <RefreshCw className="w-8 h-8 mb-2 opacity-40" />
              Aún no hay marcaciones registradas hoy.
            </div>
          ) : (
            <div className="space-y-2.5 overflow-y-auto max-h-[420px] pr-1">
              {todayRecords.map((r) => (
                <div
                  key={r.id}
                  className="bg-white/80 border border-slate-200/80 rounded-2xl p-3 space-y-1.5 shadow-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold text-slate-900 text-sm truncate">
                      {r.workerName}
                    </div>
                    <span
                      className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                        r.status === 'TARDANZA'
                          ? 'bg-rose-100 text-rose-700'
                          : r.status === 'A TIEMPO'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {r.status}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <LogIn className="w-3.5 h-3.5 text-emerald-600" />
                      {r.checkInTime || '--:--'}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <LogOut className="w-3.5 h-3.5 text-indigo-600" />
                      {r.checkOutTime || 'Pendiente'}
                    </span>
                  </div>
                  {(r.lateMinutes > 0 || r.overtimeMinutes > 0) && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {r.lateMinutes > 0 && (
                        <span className="text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded-lg">
                          Debe: {formatMinutesToHHMM(r.lateMinutes)}
                        </span>
                      )}
                      {r.overtimeMinutes > 0 && (
                        <span className="text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded-lg">
                          Extra: +{formatMinutesToHHMM(r.overtimeMinutes)}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
