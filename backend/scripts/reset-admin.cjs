#!/usr/bin/env node
// Ce script s'exécute depuis la machine du backend, avec accès au fichier SQLite.
const { DatabaseSync } = require('node:sqlite');
const { randomBytes, scryptSync } = require('node:crypto');
const { resolve } = require('node:path');
const { existsSync } = require('node:fs');
const envPath = resolve(__dirname, '../.env');
if (existsSync(envPath)) process.loadEnvFile(envPath);
const username = process.argv[2]?.trim().toLowerCase();
if (!username) {
  console.error('Utilisation : npm run admin:reset -- identifiant');
  process.exit(1);
}
const path =
  process.env.ATLAS_DB_PATH || resolve(__dirname, '../data/atlas.sqlite');
if (!existsSync(path)) {
  console.error('Base Atlas introuvable.');
  process.exit(1);
}
const db = new DatabaseSync(path);
try {
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; BEGIN IMMEDIATE;');
  const user = db
    .prepare("SELECT id FROM users WHERE username=? AND role='admin'")
    .get(username);
  if (!user) throw new Error('Administrateur introuvable.');
  const password = randomBytes(18).toString('base64url');
  const salt = randomBytes(16).toString('hex');
  const key = scryptSync(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
  db.prepare('UPDATE users SET password_hash=?,active=1 WHERE id=?').run(
    salt + ':' + key.toString('hex'),
    user.id,
  );
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);
  db.exec('COMMIT;');
  console.log('Nouveau mot de passe administrateur : ' + password);
  console.log(
    'Connecte-toi puis personnalise ce mot de passe dans Compte et sécurité.',
  );
} catch (error) {
  try {
    db.exec('ROLLBACK;');
  } catch {}
  console.error(error.message);
  process.exitCode = 1;
} finally {
  db.close();
}
