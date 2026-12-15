import crypto from 'node:crypto'
import { config } from './config.js'
import { one, query } from './db.js'
import { hashPassword } from './modules/auth/routes.js'
import { settingsDefaults } from './modules/settings/service.js'

/**
 * Idempotent first-run setup. Creates only real, required records — no demo data:
 *  1. default settings (school profile from the Itqaan Academy website)
 *  2. the first admin account (ADMIN_USERNAME / ADMIN_PASSWORD) and its staff record
 *  3. the academy's classes (age programmes from the website; fees are set by the admin)
 */
export async function ensureBaseData() {
  for (const [key, value] of Object.entries(settingsDefaults)) {
    await query('INSERT INTO app_settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING', [key, JSON.stringify(value)])
  }

  const admins = await one<{ n: number }>(`SELECT count(*)::int AS n FROM users WHERE role = 'admin'`)
  if (!admins?.n) {
    const provided = config.adminPassword.length >= 8
    const password = provided ? config.adminPassword : crypto.randomBytes(9).toString('base64url')
    const admin = await one<{ id: number }>(
      `INSERT INTO users (username, password_hash, full_name, role, must_change_password) VALUES ($1, $2, $3, 'admin', $4) RETURNING id`,
      [config.adminUsername, await hashPassword(password), config.adminFullName, !provided],
    )
    await query(`INSERT INTO staff (full_name, position, user_id) VALUES ($1, 'admin', $2)`, [config.adminFullName, admin!.id])
    console.log('──────────────────────────────────────────────────────────────')
    console.log(`[seed] Admin account created → username: ${config.adminUsername}`)
    if (!provided) {
      console.log(`[seed] Temporary password: ${password}`)
      console.log('[seed] You will be asked to change it at first sign-in.')
    } else {
      console.log('[seed] Password: (the ADMIN_PASSWORD you configured)')
    }
    console.log('──────────────────────────────────────────────────────────────')
  }

  const classCount = await one<{ n: number }>('SELECT count(*)::int AS n FROM classes')
  if (!classCount?.n) {
    const classes: [string, string, string, number][] = [
      ['Xannaano (KG)', 'Xannaano & Aasaas — Alif, Midab, Tirada, Ciyaaro', '3 – 6', 1],
      ['Fasalka 1aad', "Higgaad & Akhris — Mucallimul Qiraa'ah", '6 – 7', 2],
      ['Fasalka 2aad', "Qur'aan & Salaad", '7 – 8', 3],
      ['Fasalka 3aad', "Qur'aan, Somali, Xisaab, Tarbiyah", '8 – 9', 4],
      ['Fasalka 4aad', "Qur'aan, Luqado & Saynis Guud", '9 – 10', 5],
    ]
    for (const [name, level, age, order] of classes) {
      await query('INSERT INTO classes (name, level, age_range, capacity, sort_order) VALUES ($1,$2,$3,25,$4)', [name, level, age, order])
    }
    console.log('[seed] Classes created')
  }
}
