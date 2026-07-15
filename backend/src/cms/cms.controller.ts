import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Param,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiParam } from '@nestjs/swagger';
import { CmsService } from './cms.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { CurrentTenant } from '../common/decorators/current-tenant.decorator';
import { Public } from '../common/decorators/public.decorator';
import { CreatePageDto } from './dto/create-page.dto';
import { UpdatePageDto } from './dto/update-page.dto';
import { CreateSectionDto, UpdateSectionDto } from './dto/create-section.dto';

@ApiTags('CMS - Landing Pages')
@Controller('v1/cms')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class CmsController {
  constructor(private readonly cmsService: CmsService) {}

  @Get('pages')
  @Permissions('cms:read')
  @ApiOperation({ summary: 'List all landing pages for tenant' })
  async getPages(@CurrentTenant('tenantId') tenantId: string) {
    const data = await this.cmsService.getPages(tenantId);
    return { data };
  }

  @Get('pages/:slug')
  @Permissions('cms:read')
  @ApiOperation({ summary: 'Get page by slug' })
  @ApiParam({ name: 'slug' })
  async getPage(
    @Param('slug') slug: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.cmsService.getPage(tenantId, slug);
    return { data };
  }

  @Post('pages')
  @Permissions('cms:create')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new landing page' })
  async createPage(
    @Body() dto: CreatePageDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.cmsService.createPage(dto, tenantId);
    return { data, message: 'Page created' };
  }

  @Put('pages/:id')
  @Permissions('cms:update')
  @ApiOperation({ summary: 'Update a page' })
  @ApiParam({ name: 'id' })
  async updatePage(
    @Param('id') id: string,
    @Body() dto: UpdatePageDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.cmsService.updatePage(id, dto, tenantId);
    return { data, message: 'Page updated' };
  }

  @Post('pages/:id/publish')
  @Permissions('cms:update')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Publish a page' })
  @ApiParam({ name: 'id' })
  async publishPage(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.cmsService.publishPage(id, tenantId);
    return { data, message: 'Page published' };
  }

  @Post('pages/:id/unpublish')
  @Permissions('cms:update')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Unpublish a page' })
  @ApiParam({ name: 'id' })
  async unpublishPage(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.cmsService.unpublishPage(id, tenantId);
    return { data, message: 'Page unpublished' };
  }

  @Delete('pages/:id')
  @Permissions('cms:delete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a page (soft delete)' })
  @ApiParam({ name: 'id' })
  async deletePage(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    await this.cmsService.deletePage(id, tenantId);
    return { message: 'Page deleted' };
  }

  @Get('pages/:pageId/sections')
  @Permissions('cms:read')
  @ApiOperation({ summary: 'Get all sections for a page' })
  @ApiParam({ name: 'pageId' })
  async getSections(
    @Param('pageId') pageId: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.cmsService.getSections(pageId, tenantId);
    return { data };
  }

  @Post('pages/:pageId/sections')
  @Permissions('cms:create')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a section on a page' })
  @ApiParam({ name: 'pageId' })
  async createSection(
    @Param('pageId') pageId: string,
    @Body() dto: CreateSectionDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.cmsService.createSection(pageId, dto, tenantId);
    return { data, message: 'Section created' };
  }

  @Put('pages/:pageId/sections/:sectionId')
  @Permissions('cms:update')
  @ApiOperation({ summary: 'Update a section' })
  @ApiParam({ name: 'pageId' })
  @ApiParam({ name: 'sectionId' })
  async updateSection(
    @Param('pageId') pageId: string,
    @Param('sectionId') sectionId: string,
    @Body() dto: UpdateSectionDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.cmsService.updateSection(pageId, sectionId, dto, tenantId);
    return { data, message: 'Section updated' };
  }

  @Delete('pages/:pageId/sections/:sectionId')
  @Permissions('cms:delete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a section' })
  @ApiParam({ name: 'pageId' })
  @ApiParam({ name: 'sectionId' })
  async deleteSection(
    @Param('pageId') pageId: string,
    @Param('sectionId') sectionId: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    await this.cmsService.deleteSection(pageId, sectionId, tenantId);
    return { message: 'Section deleted' };
  }

  @Post('pages/:pageId/sections/reorder')
  @Permissions('cms:update')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reorder sections on a page' })
  @ApiParam({ name: 'pageId' })
  async reorderSections(
    @Param('pageId') pageId: string,
    @Body('sectionIds') sectionIds: string[],
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.cmsService.reorderSections(pageId, sectionIds, tenantId);
    return { data, message: 'Sections reordered' };
  }

  @Public()
  @Get('public/:tenantId/:slug')
  @ApiOperation({ summary: 'Get published page (public access)' })
  @ApiParam({ name: 'tenantId' })
  @ApiParam({ name: 'slug' })
  async getPublicPage(
    @Param('tenantId') tenantId: string,
    @Param('slug') slug: string,
  ) {
    const data = await this.cmsService.getPublicPage(slug, tenantId);
    return { data };
  }
}
