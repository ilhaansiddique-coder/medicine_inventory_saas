import {
  Controller,
  Get,
  Post,
  Patch,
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
  ApiBody,
} from '@nestjs/swagger';
import { UserService } from './user.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserQueryDto } from './dto/user-query.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { CurrentTenant } from '../common/decorators/current-tenant.decorator';

@ApiTags('Users')
@Controller('v1/users')
@UseGuards(JwtAuthGuard, TenantGuard)
@ApiBearerAuth()
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Get()
  @Permissions('users.read')
  @ApiOperation({ summary: 'List all users (paginated)' })
  @ApiResponse({ status: 200, description: 'Users retrieved' })
  async findAll(
    @Query() query: UserQueryDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.userService.findAll(query, tenantId);
    return { data: data.data, meta: data.meta, message: 'Users retrieved' };
  }

  @Get('profile')
  @ApiOperation({ summary: 'Get current user profile' })
  @ApiResponse({ status: 200, description: 'Profile retrieved' })
  async profile(@CurrentUser('id') userId: string) {
    const data = await this.userService.getProfile(userId);
    return { data, message: 'Profile retrieved' };
  }

  @Patch('profile')
  @ApiOperation({ summary: 'Update current user profile' })
  @ApiResponse({ status: 200, description: 'Profile updated' })
  async updateProfile(
    @CurrentUser('id') userId: string,
    @Body() body: { firstName?: string; lastName?: string; phone?: string; avatar?: string },
  ) {
    const data = await this.userService.updateProfile(userId, body);
    return { data, message: 'Profile updated' };
  }

  @Patch('profile/password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Change current user password' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['oldPassword', 'newPassword'],
      properties: {
        oldPassword: { type: 'string', example: 'OldPass123!' },
        newPassword: { type: 'string', example: 'NewSecurePass123!' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Password changed' })
  async changePassword(
    @CurrentUser('id') userId: string,
    @Body() body: { oldPassword: string; newPassword: string },
  ) {
    const data = await this.userService.changePassword(
      userId,
      body.oldPassword,
      body.newPassword,
    );
    return { data, message: data.message };
  }

  @Get(':id')
  @Permissions('users.read')
  @ApiOperation({ summary: 'Get user by ID' })
  @ApiParam({ name: 'id' })
  @ApiResponse({ status: 200, description: 'User retrieved' })
  @ApiResponse({ status: 404, description: 'User not found' })
  async findOne(@Param('id') id: string) {
    const data = await this.userService.findById(id);
    return { data, message: 'User retrieved' };
  }

  @Post()
  @Permissions('users.create')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new user' })
  @ApiResponse({ status: 201, description: 'User created' })
  @ApiResponse({ status: 409, description: 'Email already exists' })
  async create(
    @Body() dto: CreateUserDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.userService.create(dto, tenantId);
    return { data, message: 'User created successfully' };
  }

  @Patch(':id')
  @Permissions('users.update')
  @ApiOperation({ summary: 'Update user' })
  @ApiParam({ name: 'id' })
  @ApiResponse({ status: 200, description: 'User updated' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
  ) {
    const data = await this.userService.update(id, dto);
    return { data, message: 'User updated successfully' };
  }

  @Delete(':id')
  @Permissions('users.delete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Soft delete user' })
  @ApiParam({ name: 'id' })
  @ApiResponse({ status: 200, description: 'User deleted' })
  async remove(@Param('id') id: string) {
    const data = await this.userService.delete(id);
    return { data, message: 'User deleted' };
  }

  @Patch(':id/activate')
  @Permissions('users.update')
  @ApiOperation({ summary: 'Activate user' })
  @ApiParam({ name: 'id' })
  async activate(@Param('id') id: string) {
    const data = await this.userService.activate(id);
    return { data, message: 'User activated' };
  }

  @Patch(':id/deactivate')
  @Permissions('users.update')
  @ApiOperation({ summary: 'Deactivate user' })
  @ApiParam({ name: 'id' })
  async deactivate(@Param('id') id: string) {
    const data = await this.userService.deactivate(id);
    return { data, message: 'User deactivated' };
  }
}
