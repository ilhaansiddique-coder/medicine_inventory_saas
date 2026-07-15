import { Injectable, UnauthorizedException, Logger } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtPayload } from '../../common/types';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  private readonly logger = new Logger(JwtStrategy.name);

  constructor(
    private configService: ConfigService,
    private prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('jwt.accessSecret', 'access-secret'),
    });
  }

  async validate(payload: JwtPayload) {
    try {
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

      if (!user || !user.deletedAt) {
        throw new UnauthorizedException('User not found or inactive');
      }

      if (user.status !== 'ACTIVE') {
        throw new UnauthorizedException(`Account is ${user.status.toLowerCase()}`);
      }

      const roles = user.userRoles.map((ur) => ur.role.name);
      const permissions = user.userRoles.flatMap((ur) =>
        ur.role.rolePermissions.map((rp) => rp.permission.name),
      );

      return {
        id: user.id,
        email: user.email,
        tenantId: user.tenantId,
        branchId: user.branchId,
        firstName: user.firstName,
        lastName: user.lastName,
        roles,
        permissions: [...new Set(permissions)],
        isSuperAdmin: (user as any).isSuperAdmin ?? false,
      };
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      this.logger.error('JWT validation failed', error);
      throw new UnauthorizedException('Invalid token');
    }
  }
}
