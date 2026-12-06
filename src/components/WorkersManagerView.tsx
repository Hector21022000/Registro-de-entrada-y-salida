import React, { useState } from 'react';
import {
  Camera,
  CheckCircle2,
  FolderUp,
  Trash2,
  UserPlus,
  Users,
  AlertTriangle,
} from 'lucide-react';
import type { WorkerProfile } from '../types/attendance';
import { extractFaceDescriptorFromFile } from '../utils/faceEngine';

interface WorkersManagerViewProps {
  workers: WorkerProfile[];
  onUpsertWorker: (worker: WorkerProfile) => void;
  onDeleteWorker: (workerId: string) => void;
}

export const WorkersManagerView: React.FC<WorkersManagerViewProps> = ({
  workers,
  onUpsertWorker,
  onDeleteWorker,
}) => {
  const [workerId, setWorkerId] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [processing, setProcessing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const handleSinglePhotoSubmit = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!workerId.trim() || !name.trim()) {
      setStatusMsg({
        type: 'err',
        text: 'Ingresa primero el ID/DNI y el Nombre completo del trabajador.',
      });
      return;
    }

    setProcessing(true);
    setStatusMsg(null);
    try {
      const result = await extractFaceDescriptorFromFile(file);
      if (!result) {
        setStatusMsg({
          type: 'err',
          text: 'No se detectó un rostro claro en esa foto. Usa una foto frontal bien iluminada.',
        });
        return;
      }

      onUpsertWorker({
        id: workerId.trim(),
        name: name.trim(),
        role: role.trim() || 'General',
        photoDataUrl: result.photoDataUrl,
        faceDescriptor: result.descriptor,
        createdAt: new Date().toISOString(),
      });

      setStatusMsg({
        type: 'ok',
        text: `Trabajador ${name.trim()} registrado con FaceID biométrico activo.`,
      });
      setWorkerId('');
      setName('');
      setRole('');
    } catch {
      setStatusMsg({
        type: 'err',
        text: 'Error al procesar la foto facial.',
      });
    } finally {
      setProcessing(false);
      e.target.value = '';
    }
  };

  /**
   * Carga masiva de fotos: el nombre del archivo (ej. "1001.jpg" o "Carlos Mendoza.jpg")
   * se asocia automáticamente al trabajador del Excel.
   */
  const handleBulkPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    setProcessing(true);
    let okCount = 0;
    let failCount = 0;

    for (const file of files) {
      const baseName = file.name.replace(/\.[^.]+$/, '').trim();
      const norm = baseName.toLowerCase();

      const matched = workers.find(
        (w) =>
          w.id.toLowerCase() === norm ||
          w.name.toLowerCase() === norm ||
          w.name.toLowerCase().includes(norm)
      );

      try {
        const res = await extractFaceDescriptorFromFile(file);
        if (!res) {
          failCount++;
          continue;
        }

        if (matched) {
          onUpsertWorker({
            ...matched,
            photoDataUrl: res.photoDataUrl,
            faceDescriptor: res.descriptor,
          });
        } else {
          onUpsertWorker({
            id: baseName,
            name: baseName,
            role: 'General',
            photoDataUrl: res.photoDataUrl,
            faceDescriptor: res.descriptor,
            createdAt: new Date().toISOString(),
          });
        }
        okCount++;
      } catch {
        failCount++;
      }
    }

    setProcessing(false);
    setStatusMsg({
      type: okCount > 0 ? 'ok' : 'err',
      text: `Carga masiva completada: ${okCount} fotos registradas con FaceID${
        failCount > 0 ? `, ${failCount} sin rostro válido` : ''
      }.`,
    });
    e.target.value = '';
  };

  const handleAttachPhotoToExisting = async (
    worker: WorkerProfile,
    file: File
  ) => {
    setProcessing(true);
    try {
      const res = await extractFaceDescriptorFromFile(file);
      if (!res) {
        setStatusMsg({
          type: 'err',
          text: `No se detectó rostro en la foto para ${worker.name}.`,
        });
        return;
      }
      onUpsertWorker({
        ...worker,
        photoDataUrl: res.photoDataUrl,
        faceDescriptor: res.descriptor,
      });
      setStatusMsg({
        type: 'ok',
        text: `Foto FaceID actualizada para ${worker.name}.`,
      });
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Registro Individual */}
        <div className="bg-white/75 backdrop-blur-md border border-white/60 rounded-3xl p-5 shadow-lg space-y-4">
          <div className="flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-indigo-600" />
            <h2 className="font-extrabold text-slate-900">
              Registrar Trabajador con Foto FaceID
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              placeholder="ID / DNI (ej: 1001)"
              value={workerId}
              onChange={(e) => setWorkerId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <input
              type="text"
              placeholder="Cargo / Área (ej: Ventas)"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <input
            type="text"
            placeholder="Nombre completo del trabajador"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />

          <label className="flex items-center justify-center gap-2 w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm py-3 px-4 rounded-2xl shadow cursor-pointer transition">
            <Camera className="w-4 h-4" />
            <span>
              {processing
                ? 'Procesando biometría facial...'
                : 'Subir o Tomar Foto del Trabajador'}
            </span>
            <input
              type="file"
              accept="image/*"
              capture="user"
              onChange={handleSinglePhotoSubmit}
              disabled={processing}
              className="hidden"
            />
          </label>
        </div>

        {/* Carga Masiva de Fotos */}
        <div className="bg-white/75 backdrop-blur-md border border-white/60 rounded-3xl p-5 shadow-lg space-y-4 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <FolderUp className="w-5 h-5 text-emerald-600" />
              <h2 className="font-extrabold text-slate-900">
                Carga Masiva de Fotos (Varias a la vez)
              </h2>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Si ya importaste el Excel de horarios, nombra cada foto con el{' '}
              <strong>ID/DNI</strong> o el <strong>Nombre del trabajador</strong>{' '}
              (por ejemplo <code className="bg-slate-100 px-1 rounded">1001.jpg</code> o{' '}
              <code className="bg-slate-100 px-1 rounded">Carlos Mendoza.jpg</code>) y
              selecciónalas todas juntas.
            </p>
          </div>

          <label className="flex items-center justify-center gap-2 w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm py-3 px-4 rounded-2xl shadow cursor-pointer transition">
            <FolderUp className="w-4 h-4" />
            <span>
              {processing ? 'Analizando rostros...' : 'Seleccionar Múltiples Fotos'}
            </span>
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={handleBulkPhotos}
              disabled={processing}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`p-3.5 rounded-2xl text-sm font-bold border ${
            statusMsg.type === 'ok'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : 'bg-rose-50 border-rose-300 text-rose-900'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Lista de Trabajadores */}
      <div className="bg-white/75 backdrop-blur-md border border-white/60 rounded-3xl p-5 shadow-lg space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-extrabold text-slate-900 flex items-center gap-2">
            <Users className="w-5 h-5 text-slate-700" />
            Trabajadores Registrados ({workers.length})
          </h3>
        </div>

        {workers.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">
            No hay trabajadores registrados aún. Importa tu Excel de horarios o agrega un trabajador arriba.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {workers.map((w) => {
              const hasFace = Boolean(w.faceDescriptor && w.faceDescriptor.length === 128);
              return (
                <div
                  key={w.id}
                  className="bg-white/90 border border-slate-200 rounded-2xl p-3.5 flex items-center justify-between gap-3 shadow-sm"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {w.photoDataUrl ? (
                      <img
                        src={w.photoDataUrl}
                        alt={w.name}
                        className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-slate-200 flex items-center justify-center font-black text-slate-600 shrink-0">
                        {w.name[0]}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 text-sm truncate">
                        {w.name}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        ID: {w.id} • {w.role}
                      </div>
                      {hasFace ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 mt-0.5">
                          <CheckCircle2 className="w-3 h-3" /> FaceID Activo
                        </span>
                      ) : (
                        <label className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 mt-0.5 cursor-pointer underline">
                          <AlertTriangle className="w-3 h-3" /> Subir Foto FaceID
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleAttachPhotoToExisting(w, f);
                            }}
                          />
                        </label>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onDeleteWorker(w.id)}
                    title="Eliminar trabajador"
                    className="p-2 text-slate-400 hover:text-rose-600 transition cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
