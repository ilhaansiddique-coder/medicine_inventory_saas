import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
  UseInterceptors,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery, ApiParam } from '@nestjs/swagger';
import { AuditService } from './audit.service';
import { AuditInterceptor } from './audit.interceptor';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { CurrentTenant } from '../common/decorators/current-tenant.decorator';
import { AuditQueryDto } from './dto/audit-query.dto';
import { AuditSummaryDto } from './dto/audit-summary.dto';
import { ExportAuditDto } from './dto/export-audit.dto';

@ApiTags('Audit Logs')
@Controller('v1/audit')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @Permissions('audit:read')
  @ApiOperation({ summary: 'Query paginated audit logs with filters' })
  async findAll(
    @Query() query: AuditQueryDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    return this.auditService.findAll(
      tenantId,
      query.page,
      query.limit,
      query.action,
      query.entity,
      query.userId,
      query.startDate,
      query.endDate,
      query.search,
    );
  }

  @Get('summary')
  @Permissions('audit:read')
  @ApiOperation({ summary: 'Get activity summary by action, entity, and user' })
  async getSummary(
    @Query() query: AuditSummaryDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.auditService.getActivitySummary(
      tenantId,
      query.startDate,
      query.endDate,
    );
    return { data };
  }

  @Get('recent')
  @Permissions('audit:read')
  @ApiOperation({ summary: 'Get recent activity' })
  @ApiQuery({ name: 'limit', required: false, example: 10 })
  async getRecent(
    @CurrentTenant('tenantId') tenantId: string,
    @Query('limit') limit?: number,
  ) {
    const data = await this.auditService.getRecentActivity(
      tenantId,
      Number(limit) || 10,
    );
    return { data };
  }

  @Get('entity/:entity/:entityId')
  @Permissions('audit:read')
  @ApiOperation({ summary: 'Get audit trail for a specific entity' })
  @ApiParam({ name: 'entity', example: 'MedicineCatalog' })
  @ApiParam({ name: 'entityId' })
  async getEntityAudit(
    @Param('entity') entity: string,
    @Param('entityId') entityId: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.auditService.findByEntity(entity, entityId, tenantId);
    return { data };
  }

  @Get('user/:userId')
  @Permissions('audit:read')
  @ApiOperation({ summary: 'Get all audit logs for a specific user' })
  @ApiParam({ name: 'userId' })
  async getUserAudit(
    @Param('userId') userId: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.auditService.findByUser(userId, tenantId);
    return { data };
  }

  @Post('export')
  @Permissions('audit:export')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Export audit logs in CSV or JSON format' })
  async exportLogs(
    @Body() dto: ExportAuditDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.auditService.exportLogs(
      tenantId,
      dto.format,
      dto.actions,
      dto.entities,
      dto.startDate,
      dto.endDate,
    );
    return { data, message: `${data.count} logs exported as ${dto.format}` };
  }
}
