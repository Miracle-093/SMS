import { Body, Controller, Get, Inject, Param, Post, Put, Query, Res, UseGuards } from "@nestjs/common";
import { PermissionKey, type CurrentUser } from "@aethina/shared-types";

type PdfResponse = { setHeader(name: string, value: string): unknown; send(body: Buffer): unknown };
import { AuthGuard } from "../common/auth.guard.js";
import { CurrentUserParam } from "../common/current-user.decorator.js";
import { PermissionGuard } from "../common/permission.guard.js";
import { RequirePermissions } from "../common/permissions.decorator.js";
import { AcademicsService } from "./academics.service.js";

@Controller("academics")
@UseGuards(AuthGuard, PermissionGuard)
export class AcademicsController {
  constructor(@Inject(AcademicsService) private readonly academics: AcademicsService) {}

  @Get("examinations")
  @RequirePermissions(PermissionKey.AcademicsRead)
  examinations(@CurrentUserParam() user: CurrentUser, @Query() query: Record<string, string | undefined>) {
    return this.academics.examinations(user.schoolId, query);
  }

  @Post("examinations")
  @RequirePermissions(PermissionKey.AcademicsManage)
  createExamination(@CurrentUserParam() user: CurrentUser, @Body() body: unknown) {
    return this.academics.createExamination(user, body);
  }

  @Get("assessments")
  @RequirePermissions(PermissionKey.AcademicsRead)
  assessments(@CurrentUserParam() user: CurrentUser, @Query() query: Record<string, string | undefined>) {
    return this.academics.assessments(user, query);
  }

  @Post("assessments")
  @RequirePermissions(PermissionKey.AcademicsManage)
  createAssessment(@CurrentUserParam() user: CurrentUser, @Body() body: unknown) {
    return this.academics.createAssessment(user, body);
  }

  @Get("marks-entry/:assessmentId")
  @RequirePermissions(PermissionKey.MarksEntry)
  marksEntry(@CurrentUserParam() user: CurrentUser, @Param("assessmentId") assessmentId: string) {
    return this.academics.marksEntry(user, assessmentId);
  }

  @Post("marks")
  @RequirePermissions(PermissionKey.MarksEntry)
  saveMarks(@CurrentUserParam() user: CurrentUser, @Body() body: unknown) {
    return this.academics.saveMarks(user, body);
  }

  @Post("assessments/:id/decision")
  @RequirePermissions(PermissionKey.MarksReview)
  decideAssessment(@CurrentUserParam() user: CurrentUser, @Param("id") id: string, @Body() body: unknown) {
    return this.academics.decideAssessment(user, id, body);
  }

  @Get("report-cards")
  @RequirePermissions(PermissionKey.AcademicsRead)
  reportCards(@CurrentUserParam() user: CurrentUser, @Query() query: Record<string, string | undefined>) {
    return this.academics.reportCards(user, query);
  }

  @Get("report-cards/:id/pdf")
  @RequirePermissions(PermissionKey.AcademicsRead)
  async reportCardPdf(@CurrentUserParam() user: CurrentUser, @Param("id") id: string, @Res() res: PdfResponse) {
    const { filename, buffer } = await this.academics.reportCardPdf(user, id);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.send(buffer);
  }

  @Post("report-cards/generate")
  @RequirePermissions(PermissionKey.ReportCardsPrepare)
  generateReportCards(@CurrentUserParam() user: CurrentUser, @Body() body: { termId?: string; examinationId?: string }) {
    return this.academics.generateReportCards(user, body);
  }

  @Put("report-cards/:id")
  @RequirePermissions(PermissionKey.ReportCardsPrepare)
  updateReportCard(@CurrentUserParam() user: CurrentUser, @Param("id") id: string, @Body() body: unknown) {
    return this.academics.updateReportCard(user, id, body);
  }

  @Post("report-cards/:id/publish")
  @RequirePermissions(PermissionKey.ReportCardsPublish)
  publishReportCard(@CurrentUserParam() user: CurrentUser, @Param("id") id: string) {
    return this.academics.publishReportCard(user, id);
  }

  @Get("students/:id/history")
  @RequirePermissions(PermissionKey.AcademicsRead)
  studentHistory(@CurrentUserParam() user: CurrentUser, @Param("id") id: string) {
    return this.academics.studentHistory(user, id);
  }
}
