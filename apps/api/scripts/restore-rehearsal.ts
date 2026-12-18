import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { loadRootEnv } from "./env.js";

loadRootEnv();

const dumpArg = process.argv[2];
if (!dumpArg) {
  console.error("Usage: tsx scripts/restore-rehearsal.ts <path-to-backup.dump>");
  process.exit(1);
}

const targetUrl = process.env.REHEARSAL_DATABASE_URL;
if (!targetUrl) {
  console.error("REHEARSAL_DATABASE_URL must be set explicitly to a disposable rehearsal database.");
  process.exit(1);
}

const lowerUrl = targetUrl.toLowerCase();
const isSafeTarget = lowerUrl.includes("rehearsal") || lowerUrl.includes("_dev") || lowerUrl.includes("localhost") || lowerUrl.includes("127.0.0.1");
if (!isSafeTarget) {
  console.error("Refusing to run restore rehearsal against a non-disposable database URL.");
  process.exit(1);
}

const dumpPath = path.resolve(dumpArg);
if (!existsSync(dumpPath)) {
  console.error(`Backup file not found: ${dumpPath}`);
  process.exit(1);
}

const checksumPath = `${dumpPath}.sha256`;
if (existsSync(checksumPath)) {
  const expected = readFileSync(checksumPath, "utf8").trim().split(/\s+/)[0];
  const actual = createHash("sha256").update(readFileSync(dumpPath)).digest("hex");
  if (expected !== actual) {
    console.error(`Checksum mismatch! Expected ${expected}, got ${actual}.`);
    process.exit(1);
  }
  console.log(`SHA-256 checksum verified (${actual.slice(0, 16)}...).`);
}

console.log(`Restoring ${path.basename(dumpPath)} into rehearsal database...`);
execFileSync(
  "pg_restore",
  ["--clean", "--if-exists", "--no-owner", "--no-acl", "--dbname", targetUrl, dumpPath],
  { stdio: "inherit" }
);

console.log("Running table sanity checks via psql...");
execFileSync(
  "psql",
  [
    targetUrl,
    "-c",
    `SELECT 'School' AS table_name, COUNT(*) FROM "School"
     UNION ALL SELECT 'User', COUNT(*) FROM "User"
     UNION ALL SELECT 'Student', COUNT(*) FROM "Student"
     UNION ALL SELECT 'Payment', COUNT(*) FROM "Payment";`
  ],
  { stdio: "inherit" }
);
console.log("Restore rehearsal completed successfully.");
