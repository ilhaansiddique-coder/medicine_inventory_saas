import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiParam,
  ApiQuery,
  ApiResponse,
} from '@nestjs/swagger';
import { I18nService } from './i18n.service';
import { CreateTranslationDto } from './dto/create-translation.dto';
import { TranslationQueryDto } from './dto/translation-query.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { Public } from '../common/decorators/public.decorator';
import { CurrentTenant } from '../common/decorators/current-tenant.decorator';

@ApiTags('i18n - Internationalization')
@Controller('v1/i18n')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class I18nController {
  constructor(private readonly i18nService: I18nService) {}

  @Get('languages')
  @Public()
  @ApiOperation({ summary: 'List all available system languages' })
  @ApiResponse({ status: 200, description: 'List of languages' })
  async getLanguages() {
    const data = await this.i18nService.getLanguages();
    return { data, message: 'Languages retrieved' };
  }

  @Get('languages/tenant')
  @ApiOperation({ summary: 'Get languages enabled for current tenant' })
  async getTenantLanguages(@CurrentTenant('tenantId') tenantId: string) {
    const data = await this.i18nService.getTenantLanguages(tenantId);
    return { data, message: 'Tenant languages retrieved' };
  }

  @Post('languages/tenant')
  @Permissions('settings:update')
  @ApiOperation({ summary: 'Enable a language for current tenant' })
  async enableLanguage(
    @CurrentTenant('tenantId') tenantId: string,
    @Body('languageId') languageId: string,
  ) {
    await this.i18nService.enableLanguage(tenantId, languageId);
    return { data: { languageId, enabled: true }, message: 'Language enabled' };
  }

  @Delete('languages/tenant/:languageId')
  @Permissions('settings:update')
  @ApiOperation({ summary: 'Disable a language for current tenant' })
  @ApiParam({ name: 'languageId', description: 'Language ID to disable' })
  async disableLanguage(
    @CurrentTenant('tenantId') tenantId: string,
    @Param('languageId') languageId: string,
  ) {
    await this.i18nService.disableLanguage(tenantId, languageId);
    return { data: { languageId, enabled: false }, message: 'Language disabled' };
  }

  @Get('translations')
  @ApiOperation({ summary: 'Get translations (paginated or by namespace)' })
  @ApiQuery({ name: 'language', required: false, type: String })
  @ApiQuery({ name: 'namespace', required: false, type: String })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async getTranslations(
    @Query() query: TranslationQueryDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const language = query.language || 'en';
    const result = await this.i18nService.getTranslationsPaginated(
      language,
      query.namespace,
      query.page ?? 1,
      query.limit ?? 50,
      query.search,
    );
    return { ...result, message: 'Translations retrieved' };
  }

  @Post('translations')
  @Permissions('settings:update')
  @ApiOperation({ summary: 'Create or update a translation' })
  @ApiResponse({ status: 201, description: 'Translation saved' })
  @HttpCode(HttpStatus.CREATED)
  async createTranslation(
    @Body() dto: CreateTranslationDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    await this.i18nService.setTranslation(
      dto.key,
      dto.language,
      dto.value,
      tenantId,
    );
    return {
      data: { key: dto.key, language: dto.language, value: dto.value },
      message: 'Translation saved',
    };
  }

  @Put('translations/bulk')
  @Permissions('settings:update')
  @ApiOperation({ summary: 'Batch upsert translations' })
  async bulkUpsertTranslations(
    @Body('translations')
    translations: Array<{ key: string; language: string; value: string }>,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const result = await this.i18nService.setTranslations(translations, tenantId);
    return { data: result, message: `Imported ${result.count} translations` };
  }

  @Delete('translations')
  @Permissions('settings:delete')
  @ApiOperation({ summary: 'Delete a translation by key and language' })
  @ApiQuery({ name: 'key', required: true, description: 'Translation key' })
  @ApiQuery({ name: 'language', required: true, description: 'Language code' })
  @HttpCode(HttpStatus.OK)
  async deleteTranslation(
    @Query('key') key: string,
    @Query('language') language: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    if (!key || !language) {
      return { message: 'key and language query parameters are required' };
    }
    await this.i18nService.deleteTranslation(key, language, tenantId);
    return { message: 'Translation deleted' };
  }

  @Post('translations/export')
  @ApiOperation({ summary: 'Export all translations as JSON' })
  async exportTranslations(
    @Body('language') language: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.i18nService.exportTranslations(
      language || 'en',
      tenantId,
    );
    return { data, message: `Exported ${Object.keys(data).length} translations` };
  }

  @Post('translations/import')
  @Permissions('settings:update')
  @ApiOperation({ summary: 'Import translations from JSON' })
  async importTranslations(
    @Body('data') data: Record<string, string>,
    @Body('language') language: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const result = await this.i18nService.importTranslations(
      data,
      language || 'en',
      tenantId,
    );
    return { data: result, message: `Imported ${result.imported} translations` };
  }

  @Post('translations/cache/invalidate')
  @Permissions('settings:update')
  @ApiOperation({ summary: 'Invalidate the translation cache' })
  @HttpCode(HttpStatus.OK)
  async invalidateCache(@CurrentTenant('tenantId') tenantId: string) {
    await this.i18nService.invalidateCache(tenantId);
    return { message: 'Translation cache invalidated' };
  }

  @Get('namespaces')
  @ApiOperation({ summary: 'Get all translation namespaces' })
  async getNamespaces() {
    const data = await this.i18nService.getNamespaces();
    return { data, message: 'Namespaces retrieved' };
  }
}
