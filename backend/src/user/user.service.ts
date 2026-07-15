import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserQueryDto } from './dto/user-query.dto';
import * as bcrypt from 'bcryptjs';
import { PaginatedResult } from '../common/types';

@Injectable()
export class UserService {
  private readonly logger = new Logger(UserService.name);

  constructor(private prisma: PrismaService) {}

  async findAll(query: UserQueryDto, tenantId: string): Promise<PaginatedResult<any>> {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const skip = (page - 1) * limit;

    const where: any = { tenantId };

    if (query.status) {
      where.status = query.status;
    }

    if (query.search) {
      where.OR = [
        { email: { contains: query.search, mode: 'insensitive' } },
        { firstName: { contains: query.search, mode: 'insensitive' } },
        { lastName: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    if (query.role) {
      where.userRoles = {
        some: {
          role: { name: query.role },
        },
      };
    }

    if (query.branch) {
      where.branchId = query.branch;
    }

    const allowedSortFields = ['createdAt', 'email', 'firstName', 'lastName', 'status', 'updatedAt'];
    const sortBy = allowedSortFields.includes(query.sortBy) ? query.sortBy : 'createdAt';
    const sortOrder = query.sortOrder || 'desc';

    const [data, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          phone: true,
          avatar: true,
          status: true,
          lastLoginAt: true,
          emailVerifiedAt: true,
          createdAt: true,
          updatedAt: true,
          tenantId: true,
          branchId: true,
          branch: { select: { id: true, name: true, code: true } },
          userRoles: {
            include: { role: { select: { id: true, name: true, description: true } } },
          },
        },
      }),
      this.prisma.user.count({ where }),
    ]);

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

  async findById(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        avatar: true,
        status: true,
        lastLoginAt: true,
        emailVerifiedAt: true,
        twoFactorEnabled: true,
        createdAt: true,
        updatedAt: true,
        tenantId: true,
        branchId: true,
        branch: { select: { id: true, name: true, code: true } },
        userRoles: {
          include: { role: { select: { id: true, name: true, description: true } } },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  async findByEmail(email: string, tenantId: string) {
    const user = await this.prisma.user.findFirst({
      where: { email, tenantId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        status: true,
        tenantId: true,
        branchId: true,
        userRoles: {
          include: { role: { select: { id: true, name: true } } },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  async create(dto: CreateUserDto, tenantId: string) {
    const existing = await this.prisma.user.findFirst({
      where: { email: dto.email, tenantId },
    });
    if (existing) {
      throw new ConflictException('User with this email already exists in this tenant');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);

    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        passwordHash,
        firstName: dto.firstName,
        lastName: dto.lastName,
        phone: dto.phone,
        status: 'ACTIVE',
        tenantId,
        branchId: dto.branchId || null,
        preferences: dto.isSuperAdmin ? { isSuperAdmin: true } : undefined,
      } as any,
    });

    if (dto.roleIds && dto.roleIds.length > 0) {
      for (const roleId of dto.roleIds) {
        await this.prisma.userRole.create({
          data: { userId: user.id, roleId },
        });
      }
    }

    this.logger.log(`User ${dto.email} created in tenant ${tenantId}`);
    return this.findById(user.id);
  }

  async update(id: string, dto: UpdateUserDto) {
    const user = await this.findById(id);

    if (dto.email && dto.email !== user.email) {
      const existing = await this.prisma.user.findFirst({
        where: { email: dto.email, tenantId: user.tenantId },
      });
      if (existing) {
        throw new ConflictException('Email already in use');
      }
    }

    const updateData: any = {};

    if (dto.email !== undefined) updateData.email = dto.email;
    if (dto.firstName !== undefined) updateData.firstName = dto.firstName;
    if (dto.lastName !== undefined) updateData.lastName = dto.lastName;
    if (dto.phone !== undefined) updateData.phone = dto.phone;
    if (dto.avatar !== undefined) updateData.avatar = dto.avatar;
    if (dto.status !== undefined) updateData.status = dto.status;
    if (dto.branchId !== undefined) updateData.branchId = dto.branchId;
    if (dto.isSuperAdmin !== undefined) {
      updateData.preferences = { ...((user as any).preferences || {}), isSuperAdmin: dto.isSuperAdmin };
    }

    await this.prisma.user.update({
      where: { id },
      data: updateData,
    });

    if (dto.roleIds) {
      await this.prisma.userRole.deleteMany({ where: { userId: id } });
      for (const roleId of dto.roleIds) {
        await this.prisma.userRole.create({
          data: { userId: id, roleId },
        });
      }
    }

    return this.findById(id);
  }

  async delete(id: string) {
    const user = await this.findById(id);
    await this.prisma.user.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        status: 'INACTIVE',
      },
    });
    this.logger.log(`User ${id} soft-deleted`);
    return { id: user.id, status: 'INACTIVE' };
  }

  async activate(id: string) {
    const user = await this.findById(id);
    await this.prisma.user.update({
      where: { id },
      data: { status: 'ACTIVE', deletedAt: null },
    });
    this.logger.log(`User ${id} activated`);
    return this.findById(id);
  }

  async deactivate(id: string) {
    const user = await this.findById(id);
    await this.prisma.user.update({
      where: { id },
      data: { status: 'INACTIVE' },
    });
    await this.prisma.session.updateMany({
      where: { userId: id, isActive: true },
      data: { isActive: false },
    });
    this.logger.log(`User ${id} deactivated`);
    return { id: user.id, status: 'INACTIVE' };
  }

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        avatar: true,
        status: true,
        lastLoginAt: true,
        emailVerifiedAt: true,
        twoFactorEnabled: true,
        passwordChangedAt: true,
        createdAt: true,
        updatedAt: true,
        tenantId: true,
        branchId: true,
        branch: { select: { id: true, name: true, code: true } },
        tenant: { select: { id: true, name: true, slug: true, isActive: true } },
        userRoles: {
          include: {
            role: {
              include: {
                rolePermissions: {
                  include: { permission: true },
                },
              },
            },
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const roles = user.userRoles.map((ur) => ({
      id: ur.role.id,
      name: ur.role.name,
      description: ur.role.description,
      permissions: ur.role.rolePermissions.map((rp) => ({
        id: rp.permission.id,
        name: rp.permission.name,
        resource: rp.permission.resource,
        action: rp.permission.action,
      })),
    }));

    const permissions = [
      ...new Set(
        user.userRoles.flatMap((ur) =>
          ur.role.rolePermissions.map((rp) => rp.permission.name),
        ),
      ),
    ];

    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      avatar: user.avatar,
      status: user.status,
      lastLoginAt: user.lastLoginAt,
      emailVerifiedAt: user.emailVerifiedAt,
      twoFactorEnabled: user.twoFactorEnabled,
      passwordChangedAt: user.passwordChangedAt,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      tenant: user.tenant,
      branch: user.branch,
      roles,
      permissions,
    };
  }

  async changePassword(userId: string, oldPassword: string, newPassword: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const isPasswordValid = await bcrypt.compare(oldPassword, user.passwordHash);
    if (!isPasswordValid) {
      throw new BadRequestException('Current password is incorrect');
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash, passwordChangedAt: new Date() },
    });

    this.logger.log(`Password changed for user ${userId}`);
    return { message: 'Password changed successfully' };
  }

  async updateAvatar(userId: string, avatarUrl: string) {
    const user = await this.findById(userId);
    await this.prisma.user.update({
      where: { id: userId },
      data: { avatar: avatarUrl },
    });
    return this.findById(userId);
  }

  async updateProfile(userId: string, dto: { firstName?: string; lastName?: string; phone?: string; avatar?: string }) {
    const data: any = {};
    if (dto.firstName !== undefined) data.firstName = dto.firstName;
    if (dto.lastName !== undefined) data.lastName = dto.lastName;
    if (dto.phone !== undefined) data.phone = dto.phone;
    if (dto.avatar !== undefined) data.avatar = dto.avatar;

    await this.prisma.user.update({ where: { id: userId }, data });
    return this.getProfile(userId);
  }
}
