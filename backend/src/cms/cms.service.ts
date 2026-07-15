import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePageDto } from './dto/create-page.dto';
import { UpdatePageDto } from './dto/update-page.dto';
import { CreateSectionDto, UpdateSectionDto } from './dto/create-section.dto';
import { Prisma } from '@prisma/client';

@Injectable()
export class CmsService {
  private readonly logger = new Logger(CmsService.name);

  constructor(private prisma: PrismaService) {}

  async getPages(tenantId: string) {
    return this.prisma.page.findMany({
      where: { tenantId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { sections: true } },
      },
    });
  }

  async getPage(tenantId: string, slug: string) {
    const page = await this.prisma.page.findFirst({
      where: { tenantId, slug, deletedAt: null },
      include: {
        sections: {
          orderBy: { sortOrder: 'asc' },
        },
      },
    });

    if (!page) {
      throw new NotFoundException('Page not found');
    }

    return page;
  }

  async getPublicPage(slug: string, tenantId: string) {
    const page = await this.prisma.page.findFirst({
      where: {
        tenantId,
        slug,
        isPublished: true,
        publishedAt: { not: null },
        deletedAt: null,
      },
      include: {
        sections: {
          where: { isVisible: true },
          orderBy: { sortOrder: 'asc' },
        },
      },
    });

    if (!page) {
      throw new NotFoundException('Page not found');
    }

    return page;
  }

  async createPage(dto: CreatePageDto, tenantId: string) {
    return this.prisma.page.create({
      data: {
        title: dto.title,
        slug: dto.slug,
        metaTitle: dto.metaTitle,
        metaDescription: dto.metaDescription,
        metaKeywords: dto.metaKeywords,
        ogImage: dto.ogImage,
        template: dto.template,
        metadata: dto.metadata || undefined,
        tenantId,
      },
    });
  }

  async updatePage(id: string, dto: UpdatePageDto, tenantId: string) {
    const page = await this.prisma.page.findFirst({
      where: { id, tenantId, deletedAt: null },
    });

    if (!page) {
      throw new NotFoundException('Page not found');
    }

    return this.prisma.page.update({
      where: { id },
      data: {
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.slug !== undefined && { slug: dto.slug }),
        ...(dto.metaTitle !== undefined && { metaTitle: dto.metaTitle }),
        ...(dto.metaDescription !== undefined && { metaDescription: dto.metaDescription }),
        ...(dto.metaKeywords !== undefined && { metaKeywords: dto.metaKeywords }),
        ...(dto.ogImage !== undefined && { ogImage: dto.ogImage }),
        ...(dto.template !== undefined && { template: dto.template }),
        ...(dto.metadata !== undefined && { metadata: dto.metadata }),
      },
    });
  }

  async publishPage(id: string, tenantId: string) {
    const page = await this.prisma.page.findFirst({
      where: { id, tenantId, deletedAt: null },
    });

    if (!page) {
      throw new NotFoundException('Page not found');
    }

    return this.prisma.page.update({
      where: { id },
      data: { isPublished: true, publishedAt: new Date() },
    });
  }

  async unpublishPage(id: string, tenantId: string) {
    const page = await this.prisma.page.findFirst({
      where: { id, tenantId, deletedAt: null },
    });

    if (!page) {
      throw new NotFoundException('Page not found');
    }

    return this.prisma.page.update({
      where: { id },
      data: { isPublished: false, publishedAt: null },
    });
  }

  async deletePage(id: string, tenantId: string) {
    const page = await this.prisma.page.findFirst({
      where: { id, tenantId, deletedAt: null },
    });

    if (!page) {
      throw new NotFoundException('Page not found');
    }

    return this.prisma.page.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
  }

  async createSection(pageId: string, dto: CreateSectionDto, tenantId: string) {
    const page = await this.prisma.page.findFirst({
      where: { id: pageId, tenantId, deletedAt: null },
    });

    if (!page) {
      throw new NotFoundException('Page not found');
    }

    return this.prisma.section.create({
      data: {
        pageId,
        type: dto.type,
        title: dto.title,
        subtitle: dto.subtitle,
        content: dto.content || undefined,
        imageUrl: dto.imageUrl,
        linkUrl: dto.linkUrl,
        linkText: dto.linkText,
        sortOrder: dto.sortOrder ?? 0,
        isVisible: dto.isVisible ?? true,
        settings: dto.settings || undefined,
      },
    });
  }

  async updateSection(
    pageId: string,
    sectionId: string,
    dto: UpdateSectionDto,
    tenantId: string,
  ) {
    const page = await this.prisma.page.findFirst({
      where: { id: pageId, tenantId, deletedAt: null },
    });

    if (!page) {
      throw new NotFoundException('Page not found');
    }

    const section = await this.prisma.section.findFirst({
      where: { id: sectionId, pageId },
    });

    if (!section) {
      throw new NotFoundException('Section not found');
    }

    return this.prisma.section.update({
      where: { id: sectionId },
      data: {
        ...(dto.type !== undefined && { type: dto.type }),
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.subtitle !== undefined && { subtitle: dto.subtitle }),
        ...(dto.content !== undefined && { content: dto.content }),
        ...(dto.imageUrl !== undefined && { imageUrl: dto.imageUrl }),
        ...(dto.linkUrl !== undefined && { linkUrl: dto.linkUrl }),
        ...(dto.linkText !== undefined && { linkText: dto.linkText }),
        ...(dto.sortOrder !== undefined && { sortOrder: dto.sortOrder }),
        ...(dto.isVisible !== undefined && { isVisible: dto.isVisible }),
        ...(dto.settings !== undefined && { settings: dto.settings }),
      },
    });
  }

  async deleteSection(pageId: string, sectionId: string, tenantId: string) {
    const page = await this.prisma.page.findFirst({
      where: { id: pageId, tenantId, deletedAt: null },
    });

    if (!page) {
      throw new NotFoundException('Page not found');
    }

    const section = await this.prisma.section.findFirst({
      where: { id: sectionId, pageId },
    });

    if (!section) {
      throw new NotFoundException('Section not found');
    }

    return this.prisma.section.delete({ where: { id: sectionId } });
  }

  async getSections(pageId: string, tenantId: string) {
    const page = await this.prisma.page.findFirst({
      where: { id: pageId, tenantId, deletedAt: null },
    });

    if (!page) {
      throw new NotFoundException('Page not found');
    }

    return this.prisma.section.findMany({
      where: { pageId },
      orderBy: { sortOrder: 'asc' },
    });
  }

  async reorderSections(pageId: string, sectionIds: string[], tenantId: string) {
    const page = await this.prisma.page.findFirst({
      where: { id: pageId, tenantId, deletedAt: null },
    });

    if (!page) {
      throw new NotFoundException('Page not found');
    }

    await Promise.all(
      sectionIds.map((sectionId, index) =>
        this.prisma.section.update({
          where: { id: sectionId },
          data: { sortOrder: index },
        }),
      ),
    );

    return this.getSections(pageId, tenantId);
  }
}
