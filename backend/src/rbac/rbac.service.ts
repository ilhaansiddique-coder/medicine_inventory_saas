import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateRoleDto } from './dto/create-role.dto';
import { UpdateRoleDto } from './dto/update-role.dto';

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
export class RbacService {
  private readonly logger = new Logger(RbacService.name);

  constructor(private prisma: PrismaService) {}

  async getRoles(tenantId: string) {
    return this.prisma.role.findMany({
      where: { tenantId },
      include: {
        _count: { select: { userRoles: true, rolePermissions: true } },
      },
      orderBy: { name: 'asc' },
    });
  }

  async getRoleById(id: string, tenantId: string) {
    const role = await this.prisma.role.findFirst({
      where: { id, tenantId },
      include: {
        rolePermissions: {
          include: { permission: true },
        },
        userRoles: {
          include: {
            user: {
              select: {
                id: true,
                email: true,
                firstName: true,
                lastName: true,
                status: true,
              },
            },
          },
        },
        _count: { select: { userRoles: true } },
      },
    });

    if (!role) throw new NotFoundException('Role not found');
    return role;
  }

  async createRole(dto: CreateRoleDto, tenantId: string) {
    const existing = await this.prisma.role.findFirst({
      where: { name: dto.name, tenantId },
    });
    if (existing) {
      throw new ConflictException(`Role '${dto.name}' already exists`);
    }

    const role = await this.prisma.role.create({
      data: {
        name: dto.name,
        description: dto.description,
        tenantId,
        isSystem: false,
      },
    });

    if (dto.permissionIds && dto.permissionIds.length > 0) {
      for (const permId of dto.permissionIds) {
        await this.prisma.rolePermission.upsert({
          where: {
            roleId_permissionId: {
              roleId: role.id,
              permissionId: permId,
            },
          },
          update: {},
          create: { roleId: role.id, permissionId: permId },
        });
      }
    }

    this.logger.log(`Role '${dto.name}' created in tenant ${tenantId}`);
    return this.getRoleById(role.id, tenantId);
  }

  async updateRole(id: string, dto: UpdateRoleDto, tenantId: string) {
    const role = await this.getRoleById(id, tenantId);

    if (role.isSystem && dto.name) {
      throw new ConflictException('Cannot rename system roles');
    }

    await this.prisma.role.update({
      where: { id },
      data: {
        name: dto.name,
        description: dto.description,
      },
    });

    if (dto.permissionIds !== undefined) {
      await this.prisma.rolePermission.deleteMany({ where: { roleId: id } });
      for (const permId of dto.permissionIds) {
        await this.prisma.rolePermission.create({
          data: { roleId: id, permissionId: permId },
        });
      }
    }

    return this.getRoleById(id, tenantId);
  }

  async deleteRole(id: string, tenantId: string) {
    const role = await this.getRoleById(id, tenantId);

    if (role.isSystem) {
      throw new ConflictException('Cannot delete system roles');
    }

    const userCount = await this.prisma.userRole.count({ where: { roleId: id } });
    if (userCount > 0) {
      throw new ConflictException(`Cannot delete role with ${userCount} assigned users`);
    }

    await this.prisma.role.delete({ where: { id } });
    this.logger.log(`Role ${id} deleted`);
    return { id };
  }

  async assignRoleToUser(userId: string, roleId: string, tenantId: string) {
    await this.prisma.role.findFirstOrThrow({ where: { id: roleId, tenantId } });

    await this.prisma.userRole.upsert({
      where: {
        userId_roleId: { userId, roleId },
      },
      update: {},
      create: { userId, roleId },
    });

    return { userId, roleId };
  }

  async removeRoleFromUser(userId: string, roleId: string, tenantId: string) {
    await this.prisma.userRole.deleteMany({
      where: { userId, roleId },
    });

    return { userId, roleId };
  }

  async getPermissions() {
    return this.prisma.permission.findMany({
      orderBy: [{ resource: 'asc' }, { action: 'asc' }],
    });
  }

  async getPermissionsByRole(roleId: string, tenantId: string) {
    const role = await this.getRoleById(roleId, tenantId);
    return role.rolePermissions.map((rp) => rp.permission);
  }

  async setRolePermissions(roleId: string, permissionIds: string[], tenantId: string) {
    await this.getRoleById(roleId, tenantId);

    await this.prisma.$transaction([
      this.prisma.rolePermission.deleteMany({ where: { roleId } }),
      ...permissionIds.map((permId) =>
        this.prisma.rolePermission.create({
          data: { roleId, permissionId: permId },
        }),
      ),
    ]);

    return this.getPermissionsByRole(roleId, tenantId);
  }

  async seedDefaultRoles(tenantId: string) {
    const roleIds = new Map<string, string>();

    await this.seedPermissions();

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
            create: { roleId: role.id, permissionId: perm.id },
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
              create: { roleId: role.id, permissionId: permId },
            });
          }
        }
      }
    }

    this.logger.log(`Default roles seeded for tenant ${tenantId}`);
    return roleIds;
  }

  async checkUserPermission(userId: string, permission: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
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

    if (!user || user.deletedAt) return false;

    const isSuperAdmin = (user as any).preferences?.isSuperAdmin ?? false;
    if (isSuperAdmin) return true;

    const permissions = user.userRoles.flatMap((ur) =>
      ur.role.rolePermissions.map((rp) => rp.permission.name),
    );

    return [...new Set(permissions)].includes(permission);
  }

  async getUserPermissions(userId: string): Promise<string[]> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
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

    if (!user || user.deletedAt) return [];

    const permissions = user.userRoles.flatMap((ur) =>
      ur.role.rolePermissions.map((rp) => rp.permission.name),
    );

    return [...new Set(permissions)];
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
}
