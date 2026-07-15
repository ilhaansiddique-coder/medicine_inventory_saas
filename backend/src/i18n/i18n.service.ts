import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';

@Injectable()
export class I18nService {
  private readonly logger = new Logger(I18nService.name);
  private readonly CACHE_PREFIX = 'i18n:';
  private readonly CACHE_TTL = parseInt(process.env.I18N_CACHE_TTL || '3600', 10);
  private readonly DEFAULT_LANGUAGE = process.env.I18N_DEFAULT_LANGUAGE || 'en';
  private readonly FALLBACK_LANGUAGE = process.env.I18N_FALLBACK_LANGUAGE || 'en';

  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
  ) {}

  async init(): Promise<void> {
    const existingLangs = await this.prisma.language.count();
    if (existingLangs > 0) {
      this.logger.log(`Languages already seeded (${existingLangs} found), skipping init`);
      return;
    }

    const languages = [
      { code: 'en', name: 'English', nativeName: 'English', isDefault: true, sortOrder: 0 },
      { code: 'es', name: 'Spanish', nativeName: 'Español', sortOrder: 1 },
      { code: 'fr', name: 'French', nativeName: 'Français', sortOrder: 2 },
      { code: 'de', name: 'German', nativeName: 'Deutsch', sortOrder: 3 },
      { code: 'ar', name: 'Arabic', nativeName: 'العربية', sortOrder: 4 },
      { code: 'pt', name: 'Portuguese', nativeName: 'Português', sortOrder: 5 },
      { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', sortOrder: 6 },
      { code: 'zh', name: 'Chinese', nativeName: '中文', sortOrder: 7 },
    ];

    for (const lang of languages) {
      await this.prisma.language.create({ data: lang });
    }
    this.logger.log(`Seeded ${languages.length} default languages`);

    const defaultTranslations: Array<{ key: string; group: string; en: string }> = [
      { key: 'app.name', group: 'app', en: 'Pharmacy Management System' },
      { key: 'app.welcome', group: 'app', en: 'Welcome to Pharmacy Management System' },
      { key: 'app.description', group: 'app', en: 'Efficient medicine inventory and pharmacy management' },
      { key: 'common.save', group: 'common', en: 'Save' },
      { key: 'common.cancel', group: 'common', en: 'Cancel' },
      { key: 'common.delete', group: 'common', en: 'Delete' },
      { key: 'common.edit', group: 'common', en: 'Edit' },
      { key: 'common.create', group: 'common', en: 'Create' },
      { key: 'common.search', group: 'common', en: 'Search' },
      { key: 'common.filter', group: 'common', en: 'Filter' },
      { key: 'common.reset', group: 'common', en: 'Reset' },
      { key: 'common.submit', group: 'common', en: 'Submit' },
      { key: 'common.back', group: 'common', en: 'Back' },
      { key: 'common.next', group: 'common', en: 'Next' },
      { key: 'common.previous', group: 'common', en: 'Previous' },
      { key: 'common.loading', group: 'common', en: 'Loading...' },
      { key: 'common.noData', group: 'common', en: 'No data available' },
      { key: 'common.confirm', group: 'common', en: 'Confirm' },
      { key: 'common.actions', group: 'common', en: 'Actions' },
      { key: 'common.status', group: 'common', en: 'Status' },
      { key: 'common.yes', group: 'common', en: 'Yes' },
      { key: 'common.no', group: 'common', en: 'No' },
      { key: 'medicine.title', group: 'medicine', en: 'Medicines' },
      { key: 'medicine.add', group: 'medicine', en: 'Add Medicine' },
      { key: 'medicine.name', group: 'medicine', en: 'Medicine Name' },
      { key: 'medicine.genericName', group: 'medicine', en: 'Generic Name' },
      { key: 'medicine.category', group: 'medicine', en: 'Category' },
      { key: 'medicine.price', group: 'medicine', en: 'Price' },
      { key: 'medicine.stock', group: 'medicine', en: 'Stock' },
      { key: 'medicine.expiryDate', group: 'medicine', en: 'Expiry Date' },
      { key: 'medicine.batchNumber', group: 'medicine', en: 'Batch Number' },
      { key: 'medicine.lowStock', group: 'medicine', en: 'Low Stock Alert' },
      { key: 'medicine.expired', group: 'medicine', en: 'Expired' },
      { key: 'sale.title', group: 'sale', en: 'Sales' },
      { key: 'sale.newSale', group: 'sale', en: 'New Sale' },
      { key: 'sale.invoice', group: 'sale', en: 'Invoice' },
      { key: 'sale.total', group: 'sale', en: 'Total' },
      { key: 'purchase.title', group: 'purchase', en: 'Purchases' },
      { key: 'purchase.newPurchase', group: 'purchase', en: 'New Purchase' },
      { key: 'report.title', group: 'report', en: 'Reports' },
      { key: 'report.generate', group: 'report', en: 'Generate Report' },
      { key: 'user.profile', group: 'user', en: 'Profile' },
      { key: 'user.settings', group: 'user', en: 'Settings' },
      { key: 'user.logout', group: 'user', en: 'Logout' },
      { key: 'user.login', group: 'user', en: 'Login' },
      { key: 'user.register', group: 'user', en: 'Register' },
      { key: 'dashboard.title', group: 'dashboard', en: 'Dashboard' },
      { key: 'dashboard.summary', group: 'dashboard', en: 'Summary' },
      { key: 'dashboard.recentSales', group: 'dashboard', en: 'Recent Sales' },
      { key: 'dashboard.lowStock', group: 'dashboard', en: 'Low Stock Items' },
      { key: 'errors.unauthorized', group: 'errors', en: 'You are not authorized' },
      { key: 'errors.forbidden', group: 'errors', en: 'Access denied' },
      { key: 'errors.notFound', group: 'errors', en: 'Resource not found' },
      { key: 'errors.serverError', group: 'errors', en: 'Internal server error' },
      { key: 'errors.validation', group: 'errors', en: 'Validation error' },
    ];

    const enLang = await this.prisma.language.findUnique({ where: { code: 'en' } });
    if (!enLang) return;

    for (const t of defaultTranslations) {
      const translationKey = await this.prisma.translationKey.upsert({
        where: { key: t.key },
        create: { key: t.key, group: t.group, description: t.en },
        update: {},
      });

      await this.prisma.translationValue.upsert({
        where: {
          translationKeyId_languageId: {
            translationKeyId: translationKey.id,
            languageId: enLang.id,
          },
        },
        create: {
          translationKeyId: translationKey.id,
          languageId: enLang.id,
          value: t.en,
        },
        update: { value: t.en },
      });
    }

    this.logger.log(`Seeded ${defaultTranslations.length} default English translations`);
  }

  private getCacheKey(key: string, language: string, tenantId?: string): string {
    const scope = tenantId ?? 'system';
    return `${this.CACHE_PREFIX}${scope}:${language}:${key}`;
  }

  private interpolateParams(value: string, params?: Record<string, any>): string {
    if (!params) return value;

    let result = value;
    for (const [paramKey, paramValue] of Object.entries(params)) {
      result = result.replace(new RegExp(`\\{\\{${paramKey}\\}\\}`, 'g'), String(paramValue ?? ''));
    }
    return result;
  }

  async translate(
    key: string,
    language: string = this.DEFAULT_LANGUAGE,
    tenantId?: string,
    params?: Record<string, any>,
  ): Promise<string> {
    const cacheKey = this.getCacheKey(key, language, tenantId);
    let value = await this.redis.get(cacheKey);

    if (value) {
      return this.interpolateParams(value, params);
    }

    value = await this.getTranslationFromDb(key, language, tenantId);

    if (!value && language !== this.FALLBACK_LANGUAGE) {
      value = await this.getTranslationFromDb(key, this.FALLBACK_LANGUAGE, tenantId);
    }

    if (!value && tenantId) {
      value = await this.getTranslationFromDb(key, language);
    }

    if (!value) {
      return key;
    }

    await this.redis.set(cacheKey, value, this.CACHE_TTL);

    return this.interpolateParams(value, params);
  }

  async translateBulk(
    keys: string[],
    language: string = this.DEFAULT_LANGUAGE,
    tenantId?: string,
  ): Promise<Record<string, string>> {
    const results: Record<string, string> = {};

    const cacheKeys = keys.map((key) => this.getCacheKey(key, language, tenantId));
    const pipelineResults: Record<string, string> = {};

    for (let i = 0; i < cacheKeys.length; i++) {
      const cached = await this.redis.get(cacheKeys[i]);
      if (cached) {
        pipelineResults[keys[i]] = cached;
      }
    }

    const missingKeys = keys.filter((k) => !pipelineResults[k]);
    if (missingKeys.length === 0) {
      return pipelineResults;
    }

    const lang = await this.prisma.language.findUnique({ where: { code: language } });
    if (!lang) {
      for (const k of missingKeys) {
        results[k] = k;
      }
      return { ...pipelineResults, ...results };
    }

    const dbTranslations = await this.prisma.translationValue.findMany({
      where: {
        languageId: lang.id,
        translationKey: {
          key: { in: missingKeys },
        },
      },
      include: { translationKey: { select: { key: true } } },
    });

    for (const t of dbTranslations) {
      results[t.translationKey.key] = t.value;
      const ck = this.getCacheKey(t.translationKey.key, language, tenantId);
      await this.redis.set(ck, t.value, this.CACHE_TTL);
    }

    for (const k of missingKeys) {
      if (!results[k]) {
        results[k] = k;
      }
    }

    return { ...pipelineResults, ...results };
  }

  async getTranslations(
    namespace: string,
    language: string = this.DEFAULT_LANGUAGE,
    tenantId?: string,
  ): Promise<Record<string, string>> {
    const lang = await this.prisma.language.findUnique({ where: { code: language } });
    if (!lang) {
      return {};
    }

    const translations = await this.prisma.translationValue.findMany({
      where: {
        languageId: lang.id,
        translationKey: { group: namespace },
      },
      include: { translationKey: { select: { key: true, description: true } } },
    });

    const result: Record<string, string> = {};
    for (const t of translations) {
      result[t.translationKey.key] = t.value;
    }

    return result;
  }

  async setTranslation(
    key: string,
    language: string,
    value: string,
    tenantId?: string,
  ): Promise<void> {
    const lang = await this.prisma.language.findUnique({
      where: { code: language },
    });
    if (!lang) {
      throw new NotFoundException(`Language '${language}' not found`);
    }

    let translationKey = await this.prisma.translationKey.findUnique({
      where: { key },
    });

    if (!translationKey) {
      const namespace = key.includes('.') ? key.split('.')[0] : 'common';
      translationKey = await this.prisma.translationKey.create({
        data: {
          key,
          group: namespace,
        },
      });
    }

    await this.prisma.translationValue.upsert({
      where: {
        translationKeyId_languageId: {
          translationKeyId: translationKey.id,
          languageId: lang.id,
        },
      },
      create: {
        translationKeyId: translationKey.id,
        languageId: lang.id,
        value,
      },
      update: { value },
    });

    const cacheKey = this.getCacheKey(key, language, tenantId);
    await this.redis.del(cacheKey);

    this.logger.debug(`Translation set: ${key} (${language})`);
  }

  async setTranslations(
    translations: Array<{ key: string; language: string; value: string }>,
    tenantId?: string,
  ): Promise<{ success: boolean; count: number; errors: string[] }> {
    const errors: string[] = [];
    let count = 0;

    for (const t of translations) {
      try {
        await this.setTranslation(t.key, t.language, t.value, tenantId);
        count++;
      } catch (err: any) {
        errors.push(`${t.key}: ${err.message}`);
      }
    }

    return { success: errors.length === 0, count, errors };
  }

  async deleteTranslation(
    key: string,
    language: string,
    tenantId?: string,
  ): Promise<void> {
    const lang = await this.prisma.language.findUnique({
      where: { code: language },
    });
    if (!lang) {
      throw new NotFoundException(`Language '${language}' not found`);
    }

    const translationKey = await this.prisma.translationKey.findUnique({
      where: { key },
    });

    if (!translationKey) {
      throw new NotFoundException(`Translation key '${key}' not found`);
    }

    await this.prisma.translationValue.deleteMany({
      where: {
        translationKeyId: translationKey.id,
        languageId: lang.id,
      },
    });

    const remainingValues = await this.prisma.translationValue.count({
      where: { translationKeyId: translationKey.id },
    });

    if (remainingValues === 0) {
      await this.prisma.translationKey.delete({
        where: { id: translationKey.id },
      });
    }

    const cacheKey = this.getCacheKey(key, language, tenantId);
    await this.redis.del(cacheKey);
  }

  async getLanguages() {
    return this.prisma.language.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });
  }

  async getTenantLanguages(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { settings: true },
    });

    const allLanguages = await this.prisma.language.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });

    const disabledLanguageCodes: string[] =
      (tenant?.settings as any)?.disabledLanguages ?? [];

    return allLanguages.map((lang) => ({
      ...lang,
      direction: lang.code === 'ar' || lang.code === 'he' ? 'rtl' : 'ltr',
      enabled: !disabledLanguageCodes.includes(lang.code),
    }));
  }

  async enableLanguage(tenantId: string, languageId: string): Promise<void> {
    const language = await this.prisma.language.findUnique({
      where: { id: languageId },
    });
    if (!language) {
      throw new NotFoundException('Language not found');
    }

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { settings: true },
    });
    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }

    const settings = (tenant.settings as any) || {};
    const disabledLanguages: string[] = settings.disabledLanguages || [];
    const updatedDisabled = disabledLanguages.filter(
      (code: string) => code !== language.code,
    );

    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: {
        settings: {
          ...settings,
          disabledLanguages: updatedDisabled,
        },
      },
    });
  }

  async disableLanguage(tenantId: string, languageId: string): Promise<void> {
    const language = await this.prisma.language.findUnique({
      where: { id: languageId },
    });
    if (!language) {
      throw new NotFoundException('Language not found');
    }

    if (language.isDefault) {
      throw new BadRequestException('Cannot disable the default language');
    }

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { settings: true },
    });
    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }

    const settings = (tenant.settings as any) || {};
    const disabledLanguages: string[] = settings.disabledLanguages || [];
    if (!disabledLanguages.includes(language.code)) {
      disabledLanguages.push(language.code);
    }

    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: {
        settings: {
          ...settings,
          disabledLanguages,
        },
      },
    });
  }

  async invalidateCache(tenantId?: string): Promise<void> {
    const pattern = tenantId
      ? `${this.CACHE_PREFIX}${tenantId}:*`
      : `${this.CACHE_PREFIX}*`;
    await this.redis.delPattern(pattern);
    this.logger.log(`Invalidated i18n cache for pattern: ${pattern}`);
  }

  async exportTranslations(
    language: string,
    tenantId?: string,
  ): Promise<Record<string, string>> {
    const lang = await this.prisma.language.findUnique({
      where: { code: language },
    });
    if (!lang) {
      throw new NotFoundException(`Language '${language}' not found`);
    }

    const translations = await this.prisma.translationValue.findMany({
      where: { languageId: lang.id },
      include: { translationKey: { select: { key: true, group: true } } },
    });

    const result: Record<string, string> = {};
    for (const t of translations) {
      result[t.translationKey.key] = t.value;
    }

    return result;
  }

  async importTranslations(
    data: Record<string, string>,
    language: string,
    tenantId?: string,
  ): Promise<{ success: boolean; imported: number; errors: string[] }> {
    const errors: string[] = [];
    let imported = 0;

    for (const [key, value] of Object.entries(data)) {
      try {
        await this.setTranslation(key, language, value, tenantId);
        imported++;
      } catch (err: any) {
        errors.push(`${key}: ${err.message}`);
      }
    }

    return { success: errors.length === 0, imported, errors };
  }

  async getNamespaces(): Promise<string[]> {
    const namespaces = await this.prisma.translationKey.findMany({
      select: { group: true },
      distinct: ['group'],
    });
    return namespaces.map((n) => n.group).filter(Boolean) as string[];
  }

  async getTranslationsPaginated(
    language: string,
    namespace?: string,
    page: number = 1,
    limit: number = 50,
    search?: string,
  ) {
    const lang = await this.prisma.language.findUnique({
      where: { code: language },
    });
    if (!lang) {
      throw new NotFoundException(`Language '${language}' not found`);
    }

    const keyWhere: any = {};
    if (namespace) {
      keyWhere.group = namespace;
    }
    if (search) {
      keyWhere.key = { contains: search, mode: 'insensitive' as const };
    }

    const total = await this.prisma.translationKey.count({ where: keyWhere });

    const keys = await this.prisma.translationKey.findMany({
      where: keyWhere,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { key: 'asc' },
      include: {
        translationValues: {
          where: { languageId: lang.id },
          take: 1,
        },
      },
    });

    const data = keys.map((k) => ({
      id: k.id,
      key: k.key,
      namespace: k.group,
      description: k.description,
      value: k.translationValues[0]?.value ?? '',
    }));

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasNextPage: page < Math.ceil(total / limit),
        hasPreviousPage: page > 1,
      },
    };
  }

  private async getTranslationFromDb(
    key: string,
    language: string,
    tenantId?: string,
  ): Promise<string | null> {
    const lang = await this.prisma.language.findUnique({
      where: { code: language },
    });
    if (!lang) return null;

    const translation = await this.prisma.translationValue.findFirst({
      where: {
        translationKey: { key },
        languageId: lang.id,
      },
      select: { value: true },
    });

    return translation?.value ?? null;
  }
}
