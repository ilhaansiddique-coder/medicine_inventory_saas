import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Query,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery, ApiParam } from '@nestjs/swagger';
import { NotificationService } from './notification.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { CurrentTenant } from '../common/decorators/current-tenant.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { CreateNotificationDto, CreateBulkNotificationDto, SendToRoleDto, SendToAllDto } from './dto/create-notification.dto';
import { NotificationQueryDto } from './dto/notification-query.dto';
import { BulkUpdatePreferencesDto } from './dto/notification-preference.dto';
import { NotificationType } from '@prisma/client';

@ApiTags('Notifications')
@Controller('v1/notifications')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  @Get()
  @Permissions('notification:read')
  @ApiOperation({ summary: 'List paginated notifications for current user' })
  async findAll(
    @Query() query: NotificationQueryDto,
    @CurrentUser('id') userId: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    return this.notificationService.findAll(
      userId,
      tenantId,
      query.page,
      query.limit,
      query.type,
      query.isRead,
    );
  }

  @Get('unread')
  @Permissions('notification:read')
  @ApiOperation({ summary: 'Get unread notifications with count' })
  async findUnread(
    @CurrentUser('id') userId: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    return this.notificationService.findUnread(userId, tenantId);
  }

  @Get('count')
  @Permissions('notification:read')
  @ApiOperation({ summary: 'Get unread notifications count' })
  async getUnreadCount(
    @CurrentUser('id') userId: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const count = await this.notificationService.getUnreadCount(userId, tenantId);
    return { count };
  }

  @Post()
  @Permissions('notification:create')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a notification' })
  async create(
    @Body() dto: CreateNotificationDto,
    @CurrentUser('id') userId: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.notificationService.create(dto, dto.userId || userId, tenantId);
    return { data, message: 'Notification created' };
  }

  @Post('bulk')
  @Permissions('notification:create')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create bulk notifications' })
  async createBulk(
    @Body() dto: CreateBulkNotificationDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const notifications = dto.notifications.map((n) => ({
      ...n,
      userId: n.userId || '',
    }));
    const data = await this.notificationService.createBulk(notifications, tenantId);
    return { data, message: `${data.length} notifications created` };
  }

  @Post('send-to-role')
  @Permissions('notification:create')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send notification to all users with a specific role' })
  async sendToRole(
    @Body() dto: SendToRoleDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.notificationService.sendToRole(dto.role, dto.notification, tenantId);
    return { data, message: `Notification sent to ${data.sent} users` };
  }

  @Post('send-to-all')
  @Permissions('notification:create')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send notification to all users in tenant' })
  async sendToAll(
    @Body() dto: SendToAllDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.notificationService.sendToAll(dto.notification, tenantId);
    return { data, message: `Notification broadcast to ${data.sent} users` };
  }

  @Patch(':id/read')
  @Permissions('notification:update')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark notification as read' })
  @ApiParam({ name: 'id' })
  async markAsRead(
    @Param('id') id: string,
    @CurrentUser('id') userId: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.notificationService.markAsRead(id, userId, tenantId);
    return { data, message: 'Notification marked as read' };
  }

  @Patch('read-all')
  @Permissions('notification:update')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark all notifications as read' })
  async markAllAsRead(
    @CurrentUser('id') userId: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.notificationService.markAllAsRead(userId, tenantId);
    return { data, message: 'All notifications marked as read' };
  }

  @Delete(':id')
  @Permissions('notification:delete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a notification' })
  @ApiParam({ name: 'id' })
  async delete(
    @Param('id') id: string,
    @CurrentUser('id') userId: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    await this.notificationService.delete(id, userId, tenantId);
    return { message: 'Notification deleted' };
  }

  @Delete('all')
  @Permissions('notification:delete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete all notifications for user' })
  async deleteAll(
    @CurrentUser('id') userId: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.notificationService.deleteAll(userId, tenantId);
    return { data, message: `Deleted ${data.deletedCount} notifications` };
  }

  @Get('preferences')
  @Permissions('notification:read')
  @ApiOperation({ summary: 'Get notification preferences' })
  async getPreferences(
    @CurrentUser('id') userId: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.notificationService.getNotificationPreferences(userId, tenantId);
    return { data };
  }

  @Patch('preferences')
  @Permissions('notification:update')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update notification preferences' })
  async updatePreferences(
    @Body() dto: BulkUpdatePreferencesDto,
    @CurrentUser('id') userId: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.notificationService.updateNotificationPreferences(
      userId,
      dto.preferences,
      tenantId,
    );
    return { data, message: 'Preferences updated' };
  }
}
