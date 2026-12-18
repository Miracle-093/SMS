import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { SchoolConfigController } from "./school-config.controller.js";
import { SchoolConfigService } from "./school-config.service.js";
import { SchoolProvisioningService } from "./school-provisioning.service.js";

@Module({
  imports: [AuditModule, AuthModule],
  controllers: [SchoolConfigController],
  providers: [SchoolConfigService, SchoolProvisioningService],
  exports: [SchoolProvisioningService]
})
export class SchoolConfigModule {}
