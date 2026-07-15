import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiParam,
  ApiResponse,
} from '@nestjs/swagger';
import { RbacService } from './rbac.service';
import { CreateRoleDto } from './dto/create-role.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { CurrentTenant } from '../common/decorators/current-tenant.decorator';

@ApiTags('RBAC')
@Controller('v1/rbac')
@UseGuards(JwtAuthGuard, TenantGuard)
@ApiBearerAuth()
export class RbacController {
  constructor(private readonly rbacService: RbacService) {}

  @Get('roles')
  @Permissions('roles.read')
  @ApiOperation({ summary: 'List all roles for the tenant' })
  @ApiResponse({ status: 200, description: 'Roles retrieved' })
  async getRoles(@CurrentTenant('tenantId') tenantId: string) {
    const data = await this.rbacService.getRoles(tenantId);
    return { data, message: 'Roles retrieved' };
  }

  @Get('roles/:id')
  @Permissions('roles.read')
  @ApiOperation({ summary: 'Get role by ID' })
  @ApiParam({ name: 'id' })
  @ApiResponse({ status: 200, description: 'Role retrieved' })
  @ApiResponse({ status: 404, description: 'Role not found' })
  async getRole(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.rbacService.getRoleById(id, tenantId);
    return { data, message: 'Role retrieved' };
  }

  @Post('roles')
  @Permissions('roles.create')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new role' })
  @ApiResponse({ status: 201, description: 'Role created' })
  @ApiResponse({ status: 409, description: 'Role name already exists' })
  async createRole(
    @Body() dto: CreateRoleDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.rbacService.createRole(dto, tenantId);
    return { data, message: 'Role created successfully' };
  }

  @Patch('roles/:id')
  @Permissions('roles.update')
  @ApiOperation({ summary: 'Update a role' })
  @ApiParam({ name: 'id' })
  @ApiResponse({ status: 200, description: 'Role updated' })
  async updateRole(
    @Param('id') id: string,
    @Body() dto: UpdateRoleDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.rbacService.updateRole(id, dto, tenantId);
    return { data, message: 'Role updated successfully' };
  }

  @Delete('roles/:id')
  @Permissions('roles.delete')
  @ApiOperation({ summary: 'Delete a role' })
  @ApiParam({ name: 'id' })
  @ApiResponse({ status: 200, description: 'Role deleted' })
  async deleteRole(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.rbacService.deleteRole(id, tenantId);
    return { data, message: 'Role deleted successfully' };
  }

  @Get('permissions')
  @Permissions('roles.read')
  @ApiOperation({ summary: 'List all available permissions' })
  @ApiResponse({ status: 200, description: 'Permissions retrieved' })
  async getPermissions() {
    const data = await this.rbacService.getPermissions();
    return { data, message: 'Permissions retrieved' };
  }

  @Get('roles/:id/permissions')
  @Permissions('roles.read')
  @ApiOperation({ summary: 'Get permissions for a role' })
  @ApiParam({ name: 'id' })
  async getRolePermissions(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.rbacService.getPermissionsByRole(id, tenantId);
    return { data, message: 'Role permissions retrieved' };
  }

  @Post('roles/:id/permissions')
  @Permissions('roles.update')
  @ApiOperation({ summary: 'Set permissions for a role' })
  @ApiParam({ name: 'id' })
  async setRolePermissions(
    @Param('id') id: string,
    @Body() body: { permissionIds: string[] },
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.rbacService.setRolePermissions(
      id,
      body.permissionIds,
      tenantId,
    );
    return { data, message: 'Role permissions updated' };
  }

  @Post('users/:userId/roles')
  @Permissions('roles.update')
  @ApiOperation({ summary: 'Assign role to user' })
  @ApiParam({ name: 'userId' })
  async assignRole(
    @Param('userId') userId: string,
    @Body() body: { roleId: string },
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.rbacService.assignRoleToUser(userId, body.roleId, tenantId);
    return { data, message: 'Role assigned successfully' };
  }

  @Delete('users/:userId/roles/:roleId')
  @Permissions('roles.update')
  @ApiOperation({ summary: 'Remove role from user' })
  @ApiParam({ name: 'userId' })
  @ApiParam({ name: 'roleId' })
  async removeRole(
    @Param('userId') userId: string,
    @Param('roleId') roleId: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.rbacService.removeRoleFromUser(userId, roleId, tenantId);
    return { data, message: 'Role removed successfully' };
  }

  @Post('seed')
  @Permissions('roles.create')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Seed default roles and permissions for tenant' })
  async seedRoles(@CurrentTenant('tenantId') tenantId: string) {
    const data = await this.rbacService.seedDefaultRoles(tenantId);
    const roleEntries = Array.from(data.entries()).map(([name, id]) => ({ name, id }));
    return { data: roleEntries, message: 'Default roles seeded successfully' };
  }
}
