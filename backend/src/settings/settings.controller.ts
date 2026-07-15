import {
  Controller,
  Get,
  Put,
  Delete,
  Param,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiParam } from '@nestjs/swagger';
import { SettingsService } from './settings.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { CurrentTenant } from '../common/decorators/current-tenant.decorator';
import { SetSettingDto, BulkSettingsDto } from './dto/update-settings.dto';
import { SystemPreferencesDto } from './dto/system-preferences.dto';

@ApiTags('Settings')
@Controller('v1/settings')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  @Permissions('settings:read')
  @ApiOperation({ summary: 'Get all settings for tenant' })
  async getAll(@CurrentTenant('tenantId') tenantId: string) {
    const data = await this.settingsService.getSettings(tenantId);
    return { data };
  }

  @Get('preferences')
  @Permissions('settings:read')
  @ApiOperation({ summary: 'Get system-wide preferences' })
  async getPreferences(@CurrentTenant('tenantId') tenantId: string) {
    const data = await this.settingsService.getSystemPreferences(tenantId);
    return { data };
  }

  @Put('preferences')
  @Permissions('settings:update')
  @ApiOperation({ summary: 'Update system-wide preferences' })
  async updatePreferences(
    @Body() dto: SystemPreferencesDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.settingsService.updateSystemPreferences(dto, tenantId);
    return { data, message: 'System preferences updated' };
  }

  @Get(':key')
  @Permissions('settings:read')
  @ApiOperation({ summary: 'Get a specific setting by key' })
  @ApiParam({ name: 'key', example: 'company_name' })
  async getOne(
    @Param('key') key: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.settingsService.getSetting(key, tenantId);
    return { data: { [key]: data } };
  }

  @Put()
  @Permissions('settings:update')
  @ApiOperation({ summary: 'Bulk update settings' })
  async updateBulk(
    @Body() dto: BulkSettingsDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.settingsService.setBulkSettings(dto.settings, tenantId);
    return { data, message: 'Settings updated' };
  }

  @Put(':key')
  @Permissions('settings:update')
  @ApiOperation({ summary: 'Update a single setting' })
  @ApiParam({ name: 'key' })
  async updateOne(
    @Param('key') key: string,
    @Body() dto: SetSettingDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.settingsService.setSetting(key, dto.value, tenantId);
    return { data, message: `Setting '${key}' updated` };
  }

  @Delete(':key')
  @Permissions('settings:delete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a setting' })
  @ApiParam({ name: 'key' })
  async remove(
    @Param('key') key: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    await this.settingsService.deleteSetting(key, tenantId);
    return { message: `Setting '${key}' deleted` };
  }
}
