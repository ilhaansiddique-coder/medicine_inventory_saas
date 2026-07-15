export class TenantEntity {
  id: string;
  name: string;
  slug: string;
  domain?: string;
  logo?: string;
  status: string;
  subscriptionPlan: string;
  subscriptionStatus: string;
  trialEndsAt?: Date;
  subscriptionEndsAt?: Date;
  maxUsers: number;
  maxBranches: number;
  maxWarehouses: number;
  settings: Record<string, unknown>;
  address?: string;
  phone?: string;
  email?: string;
  createdAt: Date;
  updatedAt: Date;
}
