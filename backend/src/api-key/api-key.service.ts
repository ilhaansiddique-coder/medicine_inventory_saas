import {
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateApiKeyDto, UpdateApiKeyDto } from './dto/create-api-key.dto';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import * as crypto from 'crypto';

@Injectable()
export class ApiKeyService {
  private readonly logger = new Logger(ApiKeyService.name);

  constructor(private prisma: PrismaService) {}

  async findAll(userId: string, tenantId: string) {
    return this.prisma.apiKey.findMany({
      where: { tenantId, createdById: userId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        scopes: true,
        lastUsedAt: true,
        expiresAt: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async create(dto: CreateApiKeyDto, userId: string, tenantId: string) {
    const rawKey = `pk_${uuidv4().replace(/-/g, '')}${crypto.randomBytes(16).toString('hex')}`;
    const hash = await bcrypt.hash(rawKey, 12);

    const apiKey = await this.prisma.apiKey.create({
      data: {
        name: dto.name,
        key: rawKey,
        hash,
        scopes: dto.scopes || ['read'],
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
        isActive: dto.isActive ?? true,
        createdById: userId,
        tenantId,
      },
    });

    return {
      ...apiKey,
    };
  }

  async update(id: string, dto: UpdateApiKeyDto, tenantId: string) {
    const apiKey = await this.prisma.apiKey.findFirst({
      where: { id, tenantId },
    });

    if (!apiKey) {
      throw new NotFoundException('API key not found');
    }

    return this.prisma.apiKey.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.scopes !== undefined && { scopes: dto.scopes }),
        ...(dto.expiresAt !== undefined && {
          expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
        }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      },
      select: {
        id: true,
        name: true,
        scopes: true,
        lastUsedAt: true,
        expiresAt: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async revoke(id: string, tenantId: string) {
    const apiKey = await this.prisma.apiKey.findFirst({
      where: { id, tenantId },
    });

    if (!apiKey) {
      throw new NotFoundException('API key not found');
    }

    return this.prisma.apiKey.update({
      where: { id },
      data: { isActive: false },
      select: {
        id: true,
        name: true,
        isActive: true,
        updatedAt: true,
      },
    });
  }

  async delete(id: string, tenantId: string) {
    const apiKey = await this.prisma.apiKey.findFirst({
      where: { id, tenantId },
    });

    if (!apiKey) {
      throw new NotFoundException('API key not found');
    }

    return this.prisma.apiKey.delete({ where: { id } });
  }

  async validateKey(rawKey: string) {
    const keys = await this.prisma.apiKey.findMany({
      where: { isActive: true },
    });

    for (const apiKey of keys) {
      const isValid = await bcrypt.compare(rawKey, apiKey.hash);
      if (isValid) {
        if (apiKey.expiresAt && apiKey.expiresAt < new Date()) {
          throw new UnauthorizedException('API key has expired');
        }

        await this.prisma.apiKey.update({
          where: { id: apiKey.id },
          data: { lastUsedAt: new Date() },
        });

        return {
          id: apiKey.id,
          tenantId: apiKey.tenantId,
          name: apiKey.name,
          scopes: apiKey.scopes,
          createdById: apiKey.createdById,
        };
      }
    }

    throw new UnauthorizedException('Invalid API key');
  }

  async getKeyFromHash(hash: string) {
    return this.prisma.apiKey.findFirst({
      where: { hash },
      select: {
        id: true,
        name: true,
        tenantId: true,
        scopes: true,
        lastUsedAt: true,
        expiresAt: true,
        isActive: true,
        createdById: true,
      },
    });
  }
}
