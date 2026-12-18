import { PrismaClient } from "@prisma/client";
import { UserRole } from "@aethina/shared-types";
import { AuditService } from "../src/audit/audit.service.js";
import { PasswordService } from "../src/auth/password.service.js";
import { SchoolProvisioningService } from "../src/school-config/school-provisioning.service.js";
import { loadRootEnv } from "./env.js";

loadRootEnv();

function arg(name: string): string | undefined {
  const prefix = `--${name}=`;
  const match = process.argv.find((value) => value.startsWith(prefix));
  return match ? match.slice(prefix.length) : undefined;
}

const name = arg("name");
const code = arg("code");
const adminDisplayName = arg("admin-name") ?? "School Administrator";
const adminEmail = arg("admin-email");
const adminPassword = arg("admin-password");
const academicYearName = arg("year") ?? String(new Date().getUTCFullYear());
const termName = arg("term") ?? "Term 1";

if (!name || !code || !adminEmail) {
  console.error(
    "Usage: npm run school:provision -- --name=\"School Name\" --code=SCH --admin-email=admin@school.ug [--admin-name=\"Admin\"] [--admin-password=...] [--year=2026] [--term=\"Term 1\"]"
  );
  process.exit(1);
}

const prisma = new PrismaClient();
const audit = new AuditService(prisma as never);
const passwords = new PasswordService();
const provisioning = new SchoolProvisioningService(prisma as never, audit, passwords);

try {
  const result = await provisioning.provisionSchool(
    {
      id: "cli-super-admin",
      schoolId: "platform",
      email: "superadmin@aethina.local",
      displayName: "CLI Super Administrator",
      roles: [UserRole.SuperAdministrator],
      permissions: [],
      mustChangePassword: false
    },
    {
      name,
      code,
      adminDisplayName,
      adminEmail,
      adminPassword,
      academicYearName,
      termName
    }
  );
  console.log(JSON.stringify(result, null, 2));
} finally {
  await prisma.$disconnect();
}
