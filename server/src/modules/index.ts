import type { Router } from 'express'
import { attendanceRouter } from './attendance/routes.js'
import { authRouter } from './auth/routes.js'
import { classesRouter } from './classes/routes.js'
import { dashboardRouter } from './dashboard/routes.js'
import { expensesRouter } from './expenses/routes.js'
import { feesRouter } from './fees/routes.js'
import { guardiansRouter } from './guardians/routes.js'
import { staffRouter } from './staff/routes.js'
import { hifdhRouter } from './hifdh/routes.js'
import { scheduleRouter } from './schedule/routes.js'
import { healthRouter } from './health/routes.js'
import { reportsRouter } from './reports/routes.js'
import { settingsRouter } from './settings/routes.js'
import { studentsRouter } from './students/routes.js'
import { photosRouter } from './photos/routes.js'
import { platformRouter } from './platform/routes.js'
import { trashRouter } from './trash/routes.js'
import { usersRouter } from './users/routes.js'
import { publicRouter, websiteRouter } from './website/routes.js'

export interface AppModule {
  /** Unique module name (also used in docs/logs). */
  name: string
  /** Mounted at /api/<basePath>. */
  basePath: string
  router: Router
}

/**
 * Module registry — the single place a domain module is plugged in.
 * To add e.g. hifdh_progress: create modules/hifdh/routes.ts, a migration
 * (migrations/002_hifdh_progress.sql), permissions in shared/constants.ts,
 * then register it below. See docs/MODULES.md.
 */
export const modules: AppModule[] = [
  { name: 'health', basePath: 'health', router: healthRouter },
  { name: 'auth', basePath: 'auth', router: authRouter },
  { name: 'settings', basePath: 'settings', router: settingsRouter },
  { name: 'users', basePath: 'users', router: usersRouter },
  { name: 'classes', basePath: 'classes', router: classesRouter },
  { name: 'staff', basePath: 'staff', router: staffRouter },
  { name: 'guardians', basePath: 'guardians', router: guardiansRouter },
  { name: 'students', basePath: 'students', router: studentsRouter },
  { name: 'photos', basePath: 'photos', router: photosRouter },
  { name: 'trash', basePath: 'trash', router: trashRouter },
  { name: 'fees', basePath: 'fees', router: feesRouter },
  { name: 'expenses', basePath: 'expenses', router: expensesRouter },
  { name: 'attendance', basePath: 'attendance', router: attendanceRouter },
  { name: 'schedule', basePath: 'schedule', router: scheduleRouter },
  { name: 'hifdh', basePath: 'hifdh', router: hifdhRouter },
  { name: 'dashboard', basePath: 'dashboard', router: dashboardRouter },
  { name: 'reports', basePath: 'reports', router: reportsRouter },
  { name: 'website', basePath: 'website', router: websiteRouter },
  { name: 'platform', basePath: 'platform', router: platformRouter },
  { name: 'public', basePath: 'public', router: publicRouter },
]
