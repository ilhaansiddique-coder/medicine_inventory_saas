import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '@prisma/client';

@Injectable()
export class SettingsService {
  private readonly logger = new Logger(SettingsService.name);

  constructor(private prisma: PrismaService) {}

  async getSettings(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { settings: true },
    });

    const systemSettings = await this.prisma.systemSettings.findMany({
      where: { isPublic: true },
      orderBy: { key: 'asc' },
    });

    const tenantSettings = (tenant?.settings as Record<string, any>) || {};

    const systemDefaults: Record<string, any> = {};
    for (const s of systemSettings) {
      systemDefaults[s.key] = s.value;
    }

    return {
      ...systemDefaults,
      ...tenantSettings,
    };
  }

  async getSetting(key: string, tenantId: string) {
    const systemSetting = await this.prisma.systemSettings.findUnique({
      where: { key },
    });

    if (systemSetting?.isPublic) {
      const tenant = await this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { settings: true },
      });

      const tenantSettings = (tenant?.settings as Record<string, any>) || {};
      if (key in tenantSettings) {
        return tenantSettings[key];
      }

      return systemSetting.value;
    }

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { settings: true },
    });

    const tenantSettings = (tenant?.settings as Record<string, any>) || {};
    if (key in tenantSettings) {
      return tenantSettings[key];
    }

    return null;
  }

  async setSetting(key: string, value: any, tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { settings: true },
    });

    const currentSettings = (tenant?.settings as Record<string, any>) || {};
    const updatedSettings = { ...currentSettings, [key]: value };

    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { settings: updatedSettings },
    });

    return { key, value };
  }

  async setBulkSettings(settings: Record<string, any>, tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { settings: true },
    });

    const currentSettings = (tenant?.settings as Record<string, any>) || {};
    const updatedSettings = { ...currentSettings, ...settings };

    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { settings: updatedSettings },
    });

    return { settings: updatedSettings };
  }

  async deleteSetting(key: string, tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { settings: true },
    });

    const currentSettings = (tenant?.settings as Record<string, any>) || {};
    delete currentSettings[key];

    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { settings: currentSettings },
    });

    return { deleted: true, key };
  }

  async getSystemPreferences(tenantId: string) {
    const allSettings = await this.getSettings(tenantId);

    return {
      timezone: allSettings['timezone'] || 'UTC',
      currency: allSettings['currency'] || 'USD',
      dateFormat: allSettings['dateFormat'] || 'MM/DD/YYYY',
      language: allSettings['language'] || 'en',
      invoicePrefix: allSettings['invoicePrefix'] || 'INV-',
      emailNotifications: allSettings['emailNotifications'] !== false,
      pushNotifications: allSettings['pushNotifications'] !== false,
      smsNotifications: allSettings['smsNotifications'] === true,
      twoFactorAuth: allSettings['twoFactorAuth'] === true,
      lowStockAlerts: allSettings['lowStockAlerts'] !== false,
      expiryAlerts: allSettings['expiryAlerts'] !== false,
      custom: allSettings['customPreferences'] || {},
    };
  }

  async updateSystemPreferences(preferences: Record<string, any>, tenantId: string) {
    const mapped: Record<string, any> = {};

    const keyMap: Record<string, string> = {
      timezone: 'timezone',
      currency: 'currency',
      dateFormat: 'dateFormat',
      language: 'language',
      invoicePrefix: 'invoicePrefix',
      emailNotifications: 'emailNotifications',
      pushNotifications: 'pushNotifications',
      smsNotifications: 'smsNotifications',
      twoFactorAuth: 'twoFactorAuth',
      lowStockAlerts: 'lowStockAlerts',
      expiryAlerts: 'expiryAlerts',
      custom: 'customPreferences',
    };

    for (const [key, value] of Object.entries(preferences)) {
      if (value !== undefined && key in keyMap) {
        mapped[keyMap[key]] = value;
      }
    }

    if (Object.keys(mapped).length === 0) {
      return this.getSystemPreferences(tenantId);
    }

    await this.setBulkSettings(mapped, tenantId);
    return this.getSystemPreferences(tenantId);
  }
}
