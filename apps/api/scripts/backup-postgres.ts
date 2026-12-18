import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadRootEnv } from "./env.js";

loadRootEnv();

const databaseUrl = process.env.BACKUP_DATABASE_URL || process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("Missing BACKUP_DATABASE_URL or DATABASE_URL environment variable.");
  process.exit(1);
}

const backupDir = path.resolve(process.env.BACKUP_DIR || path.join(process.cwd(), "../../backups/postgres"));
const retentionCount = Math.max(1, Number(process.env.BACKUP_RETENTION_COUNT || "14"));
mkdirSync(backupDir, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const dumpFilename = `aethina-sms-${stamp}.dump`;
const dumpPath = path.join(backupDir, dumpFilename);
const checksumPath = `${dumpPath}.sha256`;

console.log(`Creating PostgreSQL backup -> ${dumpPath}`);
execFileSync(
  "pg_dump",
  ["--format=custom", "--compress=9", "--no-owner", "--no-acl", "--file", dumpPath, databaseUrl],
  { stdio: "inherit" }
);

const stats = statSync(dumpPath);
if (stats.size === 0) {
  unlinkSync(dumpPath);
  throw new Error("Backup file is empty; aborting.");
}

const digest = createHash("sha256").update(readFileSync(dumpPath)).digest("hex");
writeFileSync(checksumPath, `${digest}  ${dumpFilename}\n`, "utf8");
console.log(`Backup verified: ${dumpFilename} (${stats.size} bytes, sha256=${digest.slice(0, 16)}...)`);

const dumps = readdirSync(backupDir)
  .filter((name) => name.startsWith("aethina-sms-") && name.endsWith(".dump"))
  .sort()
  .reverse();

for (const stale of dumps.slice(retentionCount)) {
  const staleDump = path.join(backupDir, stale);
  const staleSha = `${staleDump}.sha256`;
  unlinkSync(staleDump);
  try {
    unlinkSync(staleSha);
  } catch {
    // Checksum file may already be absent.
  }
  console.log(`Pruned old backup: ${stale}`);
}
