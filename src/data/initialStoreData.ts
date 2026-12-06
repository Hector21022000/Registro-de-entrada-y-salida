import type { ScheduleRule, WorkerProfile } from '../types/attendance';

const nowIso = '2026-12-06T10:00:00.000Z';

export const INITIAL_WORKERS_VILLA_UPC: WorkerProfile[] = [
  {
    id: 'JOSEPH-MAU',
    name: 'JOSEPH MAU',
    role: 'COCINEROS',
    photoDataUrl: '/workers/joseph-mau.jpg',
    createdAt: nowIso,
  },
  {
    id: 'MIGUEL-MARIN',
    name: 'MIGUEL MARIN',
    role: 'ITAMAES',
    photoDataUrl: '/workers/miguel-marin.jpg',
    createdAt: nowIso,
  },
  {
    id: 'RICHARD',
    name: 'RICHARD',
    role: 'CAJA',
    photoDataUrl: '/workers/richard.jpg',
    createdAt: nowIso,
  },
  {
    id: 'PATRICIA-ANGULO',
    name: 'PATRICIA ANGULO',
    role: 'ITAMAES',
    photoDataUrl: '/workers/patricia-angulo.jpg',
    createdAt: nowIso,
  },
  {
    id: 'FERNANDO-GRANADOS',
    name: 'FERNANDO GRANADOS',
    role: 'JEFES DE TIENDA',
    photoDataUrl: '/workers/fernando-granados.jpg',
    createdAt: nowIso,
  },
  {
    id: 'HECTOR-OGONA',
    name: 'HECTOR OGOÑA',
    role: 'CAJA',
    photoDataUrl: '/workers/hector-ogona.jpg',
    createdAt: nowIso,
  },
  {
    id: 'SARA',
    name: 'SARA',
    role: 'ITAMAES',
    createdAt: nowIso,
  },
  {
    id: 'YONAIKEL-HERNANDEZ',
    name: 'YONAIKEL HERNANDEZ',
    role: 'COCINEROS',
    createdAt: nowIso,
  },
];

function makeWeekRules(
  workerId: string,
  workerName: string,
  role: string,
  days: Record<string, [string, string] | null>,
  toleranceMinutes = 5
): ScheduleRule[] {
  return Object.entries(days)
    .filter((entry): entry is [string, [string, string]] => entry[1] !== null)
    .map(([day, [entryTime, exitTime]]) => ({
      id: `${workerId}-${day}`,
      workerId,
      workerName,
      role,
      dayOrDate: day,
      entryTime,
      exitTime,
      toleranceMinutes,
    }));
}

export const INITIAL_SCHEDULES_VILLA_UPC: ScheduleRule[] = [
  ...makeWeekRules('FERNANDO-GRANADOS', 'FERNANDO GRANADOS', 'JEFES DE TIENDA', {
    Lunes: ['09:00', '18:00'],
    Martes: ['10:00', '18:00'],
    Miércoles: ['09:00', '23:00'],
    Jueves: ['09:00', '23:00'],
    Viernes: ['09:00', '18:00'],
    Sábado: ['15:00', '23:00'],
    Domingo: null,
  }),
  ...makeWeekRules('HECTOR-OGONA', 'HECTOR OGOÑA', 'CAJA', {
    Lunes: null,
    Martes: ['15:00', '23:00'],
    Miércoles: ['14:00', '23:00'],
    Jueves: ['15:00', '23:00'],
    Viernes: ['15:00', '23:00'],
    Sábado: ['09:00', '21:00'],
    Domingo: ['14:00', '23:00'],
  }),
  ...makeWeekRules('RICHARD', 'RICHARD', 'CAJA', {
    Lunes: ['16:30', '23:00'],
    Martes: ['16:30', '23:00'],
    Miércoles: null,
    Jueves: ['16:30', '23:00'],
    Viernes: ['16:30', '23:00'],
    Sábado: ['13:00', '23:00'],
    Domingo: ['09:00', '23:00'],
  }),
  ...makeWeekRules('MIGUEL-MARIN', 'MIGUEL MARIN', 'ITAMAES', {
    Lunes: ['10:00', '23:00'],
    Martes: ['15:00', '23:00'],
    Miércoles: null,
    Jueves: ['15:00', '23:00'],
    Viernes: ['09:00', '17:00'],
    Sábado: ['15:00', '23:00'],
    Domingo: ['09:00', '18:00'],
  }),
  ...makeWeekRules('PATRICIA-ANGULO', 'PATRICIA ANGULO', 'ITAMAES', {
    Lunes: null,
    Martes: ['09:00', '18:00'],
    Miércoles: ['10:00', '23:00'],
    Jueves: ['10:00', '17:00'],
    Viernes: ['15:00', '23:00'],
    Sábado: ['09:00', '18:00'],
    Domingo: ['15:00', '23:00'],
  }),
  ...makeWeekRules('SARA', 'SARA', 'ITAMAES', {
    Lunes: null,
    Martes: ['15:00', '23:00'],
    Miércoles: ['10:00', '18:00'],
    Jueves: ['10:00', '18:00'],
    Viernes: ['15:00', '23:00'],
    Sábado: ['15:00', '23:00'],
    Domingo: ['10:00', '18:00'],
  }),
  ...makeWeekRules('JOSEPH-MAU', 'JOSEPH MAU', 'COCINEROS', {
    Lunes: ['09:00', '23:00'],
    Martes: ['10:00', '18:00'],
    Miércoles: ['10:00', '23:00'],
    Jueves: ['10:00', '23:00'],
    Viernes: ['09:00', '23:00'],
    Sábado: ['09:00', '23:00'],
    Domingo: ['09:00', '23:00'],
  }),
];
