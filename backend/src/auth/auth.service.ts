import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  ConflictException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import * as bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';

const BCRYPT_ROUNDS = 10;

const DEFAULT_PERMISSIONS = [
  { name: 'users.read', resource: 'users', action: 'read' },
  { name: 'users.create', resource: 'users', action: 'create' },
  { name: 'users.update', resource: 'users', action: 'update' },
  { name: 'users.delete', resource: 'users', action: 'delete' },
  { name: 'roles.read', resource: 'roles', action: 'read' },
  { name: 'roles.create', resource: 'roles', action: 'create' },
  { name: 'roles.update', resource: 'roles', action: 'update' },
  { name: 'roles.delete', resource: 'roles', action: 'delete' },
  { name: 'medicines.read', resource: 'medicines', action: 'read' },
  { name: 'medicines.create', resource: 'medicines', action: 'create' },
  { name: 'medicines.update', resource: 'medicines', action: 'update' },
  { name: 'medicines.delete', resource: 'medicines', action: 'delete' },
  { name: 'inventory.read', resource: 'inventory', action: 'read' },
  { name: 'inventory.create', resource: 'inventory', action: 'create' },
  { name: 'inventory.update', resource: 'inventory', action: 'update' },
  { name: 'inventory.delete', resource: 'inventory', action: 'delete' },
  { name: 'purchases.read', resource: 'purchases', action: 'read' },
  { name: 'purchases.create', resource: 'purchases', action: 'create' },
  { name: 'purchases.update', resource: 'purchases', action: 'update' },
  { name: 'purchases.delete', resource: 'purchases', action: 'delete' },
  { name: 'sales.read', resource: 'sales', action: 'read' },
  { name: 'sales.create', resource: 'sales', action: 'create' },
  { name: 'sales.update', resource: 'sales', action: 'update' },
  { name: 'sales.delete', resource: 'sales', action: 'delete' },
  { name: 'suppliers.read', resource: 'suppliers', action: 'read' },
  { name: 'suppliers.create', resource: 'suppliers', action: 'create' },
  { name: 'suppliers.update', resource: 'suppliers', action: 'update' },
  { name: 'suppliers.delete', resource: 'suppliers', action: 'delete' },
  { name: 'customers.read', resource: 'customers', action: 'read' },
  { name: 'customers.create', resource: 'customers', action: 'create' },
  { name: 'customers.update', resource: 'customers', action: 'update' },
  { name: 'customers.delete', resource: 'customers', action: 'delete' },
  { name: 'reports.read', resource: 'reports', action: 'read' },
  { name: 'reports.create', resource: 'reports', action: 'create' },
  { name: 'settings.read', resource: 'settings', action: 'read' },
  { name: 'settings.update', resource: 'settings', action: 'update' },
];

const DEFAULT_ROLES = [
  { name: 'SuperAdmin', description: 'Full system access' },
  { name: 'Admin', description: 'Administrative access' },
  { name: 'Pharmacist', description: 'Pharmacy operations access' },
  { name: 'Cashier', description: 'Sales and billing access' },
  { name: 'Viewer', description: 'Read-only access' },
];

const ROLE_PERMISSION_MAP: Record<string, string[]> = {
  Admin: [
    'users.read', 'users.create', 'users.update', 'users.delete',
    'roles.read', 'medicines.read', 'medicines.create', 'medicines.update',
    'medicines.delete', 'inventory.read', 'inventory.create', 'inventory.update',
    'inventory.delete', 'purchases.read', 'purchases.create', 'purchases.update',
    'purchases.delete', 'sales.read', 'sales.create', 'sales.update', 'sales.delete',
    'suppliers.read', 'suppliers.create', 'suppliers.update', 'suppliers.delete',
    'customers.read', 'customers.create', 'customers.update', 'customers.delete',
    'reports.read', 'reports.create', 'settings.read', 'settings.update',
  ],
  Pharmacist: [
    'medicines.read', 'medicines.create', 'medicines.update',
    'inventory.read', 'inventory.create', 'inventory.update',
    'purchases.read', 'purchases.create', 'purchases.update',
    'sales.read', 'sales.create', 'sales.update',
    'suppliers.read', 'customers.read', 'reports.read',
  ],
  Cashier: [
    'medicines.read', 'sales.read', 'sales.create', 'sales.update',
    'customers.read', 'customers.create', 'customers.update',
    'reports.read',
  ],
  Viewer: [
    'medicines.read', 'inventory.read', 'purchases.read',
    'sales.read', 'suppliers.read', 'customers.read', 'reports.read',
  ],
};

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private configService: ConfigService,
  ) {}

  async login(dto: LoginDto, ip?: string, userAgent?: string) {
    let tenant = null;

    if (dto.tenantId) {
      tenant = await this.prisma.tenant.findFirst({
        where: {
          OR: [{ slug: dto.tenantId }, { id: dto.tenantId }],
        },
      });
      if (!tenant) {
        throw new UnauthorizedException('Invalid tenant');
      }
    }

    const userWhere: any = { email: dto.email };
    if (tenant) {
      userWhere.tenantId = tenant.id;
    }

    const user = await this.prisma.user.findFirst({
      where: userWhere,
      include: {
        tenant: true,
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
      throw new UnauthorizedException('Invalid email or password');
    }

    if (user.deletedAt) {
      throw new UnauthorizedException('Account has been deleted');
    }

    if (user.status !== 'ACTIVE') {
      throw new UnauthorizedException(`Account is ${user.status.toLowerCase().replace(/_/g, ' ')}`);
    }

    if (!user.tenant.isActive) {
      throw new UnauthorizedException('Organization account is not active');
    }

    const isPasswordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isPasswordValid) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: { increment: 1 } },
      });
      throw new UnauthorizedException('Invalid email or password');
    }

    const roles = user.userRoles.map((ur) => ur.role.name);
    const permissions = user.userRoles.flatMap((ur) =>
      ur.role.rolePermissions.map((rp) => rp.permission.name),
    );

    const tokens = await this.generateTokens({
      id: user.id,
      email: user.email,
      tenantId: user.tenantId,
      branchId: user.branchId,
      roles,
      permissions: [...new Set(permissions)],
      isSuperAdmin: (user as any).isSuperAdmin ?? false,
    });

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        lastLoginAt: new Date(),
        failedLoginAttempts: 0,
      },
    });

    await this.prisma.session.create({
      data: {
        userId: user.id,
        token: tokens.refreshToken,
        ipAddress: ip || null,
        userAgent: userAgent || null,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        isActive: true,
      },
    });

    this.logger.log(`User ${user.email} logged in to tenant ${user.tenant.slug}`);

    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        avatar: user.avatar,
        roles,
        permissions: [...new Set(permissions)],
        tenant: {
          id: user.tenant.id,
          name: user.tenant.name,
          slug: user.tenant.slug,
        },
        branchId: user.branchId,
      },
    };
  }

  async register(dto: RegisterDto) {
    const existingTenant = await this.prisma.tenant.findUnique({
      where: { slug: dto.tenantSlug },
    });
    if (existingTenant) {
      throw new ConflictException(`Tenant with slug '${dto.tenantSlug}' already exists`);
    }

    const existingEmail = await this.prisma.user.findFirst({
      where: { email: dto.email },
    });
    if (existingEmail) {
      throw new ConflictException('Email is already in use');
    }

    const tenant = await this.prisma.tenant.create({
      data: {
        name: dto.tenantName,
        slug: dto.tenantSlug,
        email: dto.email,
        isActive: true,
      },
    });

    try {
      await this.seedPermissions();
      const createdPermissions = await this.seedDefaultRoles(tenant.id);

      const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
      const user = await this.prisma.user.create({
        data: {
          email: dto.email,
          passwordHash,
          firstName: dto.firstName,
          lastName: dto.lastName,
          status: 'ACTIVE',
          tenantId: tenant.id,
          emailVerifiedAt: new Date(),
          preferences: { isSuperAdmin: true },
        } as any,
      });

      const superAdminRole = await this.prisma.role.findFirst({
        where: { name: 'SuperAdmin', tenantId: tenant.id },
      });
      if (superAdminRole) {
        await this.prisma.userRole.create({
          data: { userId: user.id, roleId: superAdminRole.id },
        });
      }

      this.logger.log(`Tenant '${dto.tenantSlug}' created with admin '${dto.email}'`);

      return {
        tenant: {
          id: tenant.id,
          name: tenant.name,
          slug: tenant.slug,
        },
        user: {
          id: user.id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
        },
      };
    } catch (error) {
      await this.prisma.tenant.delete({ where: { id: tenant.id } }).catch(() => {});
      throw error;
    }
  }

  async refreshToken(refreshToken: string) {
    try {
      const payload = this.jwtService.verify(refreshToken, {
        secret: this.configService.get<string>('jwt.refreshSecret'),
      });

      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        include: {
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

      if (!user || user.deletedAt || user.status !== 'ACTIVE') {
        throw new UnauthorizedException('Invalid refresh token');
      }

      const activeSession = await this.prisma.session.findFirst({
        where: {
          userId: user.id,
          token: refreshToken,
          isActive: true,
          expiresAt: { gt: new Date() },
        },
      });

      if (!activeSession) {
        throw new UnauthorizedException('Refresh token has been revoked or expired');
      }

      const roles = user.userRoles.map((ur) => ur.role.name);
      const permissions = user.userRoles.flatMap((ur) =>
        ur.role.rolePermissions.map((rp) => rp.permission.name),
      );

      const tokens = await this.generateTokens({
        id: user.id,
        email: user.email,
        tenantId: user.tenantId,
        branchId: user.branchId,
        roles,
        permissions: [...new Set(permissions)],
        isSuperAdmin: (user as any).isSuperAdmin ?? false,
      });

      await this.prisma.session.update({
        where: { id: activeSession.id },
        data: { isActive: false },
      });

      await this.prisma.session.create({
        data: {
          userId: user.id,
          token: tokens.refreshToken,
          ipAddress: activeSession.ipAddress,
          userAgent: activeSession.userAgent,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          isActive: true,
        },
      });

      return {
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
      };
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
  }

  async logout(userId: string) {
    await this.prisma.session.updateMany({
      where: { userId, isActive: true },
      data: { isActive: false },
    });

    this.logger.log(`User ${userId} logged out`);
    return { message: 'Logged out successfully' };
  }

  async validateUser(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        tenant: { select: { id: true, name: true, slug: true, isActive: true } },
        branch: { select: { id: true, name: true, code: true } },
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

    if (!user || user.deletedAt) {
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
      avatar: user.avatar,
      phone: user.phone,
      status: user.status,
      lastLoginAt: user.lastLoginAt,
      tenant: user.tenant,
      branch: user.branch,
      roles,
      permissions,
    };
  }

  async forgotPassword(email: string) {
    const user = await this.prisma.user.findFirst({
      where: { email },
    });

    if (user) {
      const token = uuidv4();
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

      await this.prisma.passwordReset.create({
        data: {
          userId: user.id,
          token,
          expiresAt,
        },
      });

      this.logger.log(`Password reset token generated for ${email}`);
    }

    return { message: 'If the email exists, a reset link has been sent' };
  }

  async resetPassword(token: string, newPassword: string) {
    const passwordReset = await this.prisma.passwordReset.findUnique({
      where: { token },
      include: { user: true },
    });

    if (!passwordReset) {
      throw new BadRequestException('Invalid reset token');
    }

    if (passwordReset.usedAt) {
      throw new BadRequestException('Reset token has already been used');
    }

    if (passwordReset.expiresAt < new Date()) {
      throw new BadRequestException('Reset token has expired');
    }

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: passwordReset.userId },
        data: { passwordHash, passwordChangedAt: new Date() },
      }),
      this.prisma.passwordReset.update({
        where: { id: passwordReset.id },
        data: { usedAt: new Date() },
      }),
      this.prisma.session.updateMany({
        where: { userId: passwordReset.userId, isActive: true },
        data: { isActive: false },
      }),
    ]);

    this.logger.log(`Password reset for user ${passwordReset.userId}`);
    return { message: 'Password reset successfully. Please login with your new password.' };
  }

  async generateTokens(userPayload: {
    id: string;
    email: string;
    tenantId: string;
    branchId?: string | null;
    roles: string[];
    permissions: string[];
    isSuperAdmin?: boolean;
  }): Promise<{ accessToken: string; refreshToken: string }> {
    const payload = {
      sub: userPayload.id,
      email: userPayload.email,
      tenantId: userPayload.tenantId,
      branchId: userPayload.branchId,
      roles: userPayload.roles,
      permissions: userPayload.permissions,
      isSuperAdmin: userPayload.isSuperAdmin ?? false,
    };

    const accessToken = this.jwtService.sign(payload, {
      secret: this.configService.get<string>('jwt.accessSecret'),
      expiresIn: this.configService.get<string>('jwt.accessExpiration', '15m'),
    });

    const refreshToken = this.jwtService.sign(payload, {
      secret: this.configService.get<string>('jwt.refreshSecret'),
      expiresIn: this.configService.get<string>('jwt.refreshExpiration', '7d'),
    });

    return { accessToken, refreshToken };
  }

  private async seedPermissions() {
    for (const perm of DEFAULT_PERMISSIONS) {
      await this.prisma.permission.upsert({
        where: { name: perm.name },
        update: {},
        create: {
          name: perm.name,
          resource: perm.resource,
          action: perm.action,
          description: `${perm.action} ${perm.resource}`,
        },
      });
    }
  }

  private async seedDefaultRoles(tenantId: string): Promise<Map<string, string>> {
    const roleIds = new Map<string, string>();
    const allPermissions = await this.prisma.permission.findMany();
    const permissionNameToId = new Map(
      allPermissions.map((p) => [p.name, p.id]),
    );

    for (const roleDef of DEFAULT_ROLES) {
      let role = await this.prisma.role.findFirst({
        where: { name: roleDef.name, tenantId },
      });

      if (!role) {
        role = await this.prisma.role.create({
          data: {
            name: roleDef.name,
            description: roleDef.description,
            isSystem: true,
            isDefault: true,
            tenantId,
          },
        });
      }

      roleIds.set(roleDef.name, role.id);

      if (roleDef.name === 'SuperAdmin') {
        for (const perm of allPermissions) {
          await this.prisma.rolePermission.upsert({
            where: {
              roleId_permissionId: {
                roleId: role.id,
                permissionId: perm.id,
              },
            },
            update: {},
            create: {
              roleId: role.id,
              permissionId: perm.id,
            },
          });
        }
      } else {
        const rolePerms = ROLE_PERMISSION_MAP[roleDef.name] || [];
        for (const permName of rolePerms) {
          const permId = permissionNameToId.get(permName);
          if (permId) {
            await this.prisma.rolePermission.upsert({
              where: {
                roleId_permissionId: {
                  roleId: role.id,
                  permissionId: permId,
                },
              },
              update: {},
              create: {
                roleId: role.id,
                permissionId: permId,
              },
            });
          }
        }
      }
    }

    return roleIds;
  }
}
