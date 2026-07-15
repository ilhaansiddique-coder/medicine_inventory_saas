import { PrismaClient, TextDirection, TenantStatus, SubscriptionPlanType, SubscriptionStatus, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding database...');

  // Languages
  const languages = [
    {
      code: 'en',
      name: 'English',
      nativeName: 'English',
      isDefault: true,
      isActive: true,
      direction: TextDirection.LTR,
    },
    {
      code: 'ar',
      name: 'Arabic',
      nativeName: 'العربية',
      isDefault: false,
      isActive: true,
      direction: TextDirection.RTL,
    },
    {
      code: 'fr',
      name: 'French',
      nativeName: 'Français',
      isDefault: false,
      isActive: true,
      direction: TextDirection.LTR,
    },
    {
      code: 'es',
      name: 'Spanish',
      nativeName: 'Español',
      isDefault: false,
      isActive: true,
      direction: TextDirection.LTR,
    },
  ];

  const createdLanguages: Record<string, string> = {};
  for (const lang of languages) {
    const created = await prisma.language.upsert({
      where: { code: lang.code },
      create: lang,
      update: lang,
    });
    createdLanguages[lang.code] = created.id;
    console.log(`  Language: ${lang.code}`);
  }

  // Permissions
  const resources = ['medicine', 'inventory', 'purchase', 'sale', 'supplier', 'customer', 'user', 'role', 'tenant', 'report', 'webhook', 'settings'];
  const actions = ['create', 'read', 'update', 'delete', 'manage'];

  const createdPermissions: Record<string, string> = {};
  for (const resource of resources) {
    for (const action of actions) {
      const name = `${resource}:${action}`;
      const perm = await prisma.permission.upsert({
        where: { name },
        create: {
          name,
          resource,
          action,
          description: `${action} ${resource}`,
        },
        update: { resource, action },
      });
      createdPermissions[name] = perm.id;
    }
  }
  console.log(`  Permissions: ${Object.keys(createdPermissions).length}`);

  // Default tenant
  const passwordHash = await bcrypt.hash('Admin@123456', 12);
  const tenant = await prisma.tenant.upsert({
    where: { slug: 'default' },
    create: {
      name: 'Default Pharmacy',
      slug: 'default',
      status: TenantStatus.ACTIVE,
      subscriptionPlan: SubscriptionPlanType.ENTERPRISE,
      subscriptionStatus: SubscriptionStatus.ACTIVE,
      maxUsers: 99,
      maxBranches: 99,
      maxWarehouses: 99,
      email: 'admin@pharmacy.com',
      phone: '+1-000-000-0000',
      settings: { theme: 'light', timezone: 'UTC', currency: 'USD' },
    },
    update: {},
  });
  console.log(`  Tenant: ${tenant.name}`);

  // Default branch
  const branch = await prisma.branch.upsert({
    where: { code: 'HQ001' },
    create: {
      name: 'Headquarters',
      code: 'HQ001',
      address: '123 Main Street',
      phone: '+1-000-000-0000',
      email: 'hq@pharmacy.com',
      isHeadquarters: true,
      tenantId: tenant.id,
    },
    update: {},
  });
  console.log(`  Branch: ${branch.name}`);

  // Default warehouse
  const warehouse = await prisma.warehouse.upsert({
    where: { code: 'WH001' },
    create: {
      name: 'Main Warehouse',
      code: 'WH001',
      address: '123 Main Street, Storage',
      branchId: branch.id,
      tenantId: tenant.id,
    },
    update: {},
  });
  console.log(`  Warehouse: ${warehouse.name}`);

  // System Roles
  const superAdminRole = await prisma.role.upsert({
    where: { name_tenantId: { name: 'SuperAdmin', tenantId: tenant.id } },
    create: {
      name: 'SuperAdmin',
      description: 'Full system access with all permissions',
      isSystem: true,
      tenantId: tenant.id,
    },
    update: {},
  });

  const adminRole = await prisma.role.upsert({
    where: { name_tenantId: { name: 'Admin', tenantId: tenant.id } },
    create: {
      name: 'Admin',
      description: 'Administrative access',
      isSystem: true,
      tenantId: tenant.id,
    },
    update: {},
  });

  const pharmacistRole = await prisma.role.upsert({
    where: { name_tenantId: { name: 'Pharmacist', tenantId: tenant.id } },
    create: {
      name: 'Pharmacist',
      description: 'Can manage medicines, inventory, purchases, and sales',
      isSystem: true,
      tenantId: tenant.id,
    },
    update: {},
  });

  const cashierRole = await prisma.role.upsert({
    where: { name_tenantId: { name: 'Cashier', tenantId: tenant.id } },
    create: {
      name: 'Cashier',
      description: 'Can process sales and view medicines',
      isSystem: true,
      tenantId: tenant.id,
    },
    update: {},
  });

  const viewerRole = await prisma.role.upsert({
    where: { name_tenantId: { name: 'Viewer', tenantId: tenant.id } },
    create: {
      name: 'Viewer',
      description: 'Read-only access',
      isSystem: true,
      tenantId: tenant.id,
    },
    update: {},
  });

  // Assign all permissions to SuperAdmin
  const allPermissionIds = Object.values(createdPermissions);
  for (const permId of allPermissionIds) {
    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: superAdminRole.id, permissionId: permId } },
      create: { roleId: superAdminRole.id, permissionId: permId },
      update: {},
    });
  }

  // Assign relevant permissions to Admin
  const adminPermissions = allPermissionIds.filter((_id, idx) => idx % 5 !== 4);
  for (const permId of adminPermissions) {
    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: adminRole.id, permissionId: permId } },
      create: { roleId: adminRole.id, permissionId: permId },
      update: {},
    });
  }

  // Assign read/write for pharmacist
  for (const permName of Object.keys(createdPermissions)) {
    if (
      permName.startsWith('medicine:') ||
      permName.startsWith('inventory:') ||
      permName.startsWith('purchase:') ||
      permName.startsWith('sale:') ||
      permName.startsWith('supplier:') ||
      permName.startsWith('customer:')
    ) {
      if (permName.endsWith(':delete')) continue;
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: {
            roleId: pharmacistRole.id,
            permissionId: createdPermissions[permName],
          },
        },
        create: { roleId: pharmacistRole.id, permissionId: createdPermissions[permName] },
        update: {},
      });
    }
  }

  // Cashier: read medicines, create/read sales, read customers
  const cashierPerms = ['medicine:read', 'sale:create', 'sale:read', 'customer:read'];
  for (const permName of cashierPerms) {
    if (createdPermissions[permName]) {
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: {
            roleId: cashierRole.id,
            permissionId: createdPermissions[permName],
          },
        },
        create: { roleId: cashierRole.id, permissionId: createdPermissions[permName] },
        update: {},
      });
    }
  }

  // Viewer: read only
  for (const permName of Object.keys(createdPermissions)) {
    if (permName.endsWith(':read')) {
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: {
            roleId: viewerRole.id,
            permissionId: createdPermissions[permName],
          },
        },
        create: { roleId: viewerRole.id, permissionId: createdPermissions[permName] },
        update: {},
      });
    }
  }

  console.log('  Roles & Permissions assigned');

  // Default Super Admin user
  const superAdminUser = await prisma.user.upsert({
    where: { email_tenantId: { email: 'admin@pharmacy.com', tenantId: tenant.id } },
    create: {
      email: 'admin@pharmacy.com',
      passwordHash,
      firstName: 'Super',
      lastName: 'Admin',
      status: UserStatus.ACTIVE,
      isSuperAdmin: true,
      emailVerified: true,
      tenantId: tenant.id,
      branchId: branch.id,
    },
    update: {},
  });

  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: superAdminUser.id, roleId: superAdminRole.id } },
    create: { userId: superAdminUser.id, roleId: superAdminRole.id },
    update: {},
  });

  console.log(`  Super Admin user: ${superAdminUser.email}`);

  // Default translation keys
  const defaultTranslations = [
    { key: 'app.name', namespace: 'common', description: 'Application name' },
    { key: 'app.welcome', namespace: 'common', description: 'Welcome message' },
    { key: 'app.login', namespace: 'common', description: 'Login button text' },
    { key: 'app.logout', namespace: 'common', description: 'Logout button text' },
    { key: 'dashboard.title', namespace: 'dashboard', description: 'Dashboard title' },
    { key: 'dashboard.totalMedicines', namespace: 'dashboard', description: 'Total medicines label' },
    { key: 'dashboard.totalSales', namespace: 'dashboard', description: 'Total sales label' },
    { key: 'dashboard.lowStock', namespace: 'dashboard', description: 'Low stock alert' },
    { key: 'dashboard.expiringSoon', namespace: 'dashboard', description: 'Expiring soon alert' },
    { key: 'medicine.add', namespace: 'medicine', description: 'Add medicine button' },
    { key: 'medicine.edit', namespace: 'medicine', description: 'Edit medicine button' },
    { key: 'medicine.delete', namespace: 'medicine', description: 'Delete medicine button' },
    { key: 'medicine.search', namespace: 'medicine', description: 'Search medicine placeholder' },
    { key: 'inventory.lowStock', namespace: 'inventory', description: 'Low stock warning' },
    { key: 'inventory.expired', namespace: 'inventory', description: 'Expired medicine warning' },
    { key: 'sale.completed', namespace: 'sales', description: 'Sale completed message' },
    { key: 'sale.failed', namespace: 'sales', description: 'Sale failed message' },
    { key: 'user.profile', namespace: 'user', description: 'User profile' },
    { key: 'user.settings', namespace: 'user', description: 'User settings' },
    { key: 'error.unauthorized', namespace: 'errors', description: 'Unauthorized error' },
    { key: 'error.notFound', namespace: 'errors', description: 'Not found error' },
    { key: 'error.serverError', namespace: 'errors', description: 'Server error' },
    { key: 'error.validation', namespace: 'errors', description: 'Validation error' },
    { key: 'error.tenantNotFound', namespace: 'errors', description: 'Tenant not found' },
  ];

  const translationValues: Record<string, Record<string, string>> = {
    en: {
      'app.name': 'Pharmacy Management System',
      'app.welcome': 'Welcome to Pharmacy Management System',
      'app.login': 'Login',
      'app.logout': 'Logout',
      'dashboard.title': 'Dashboard',
      'dashboard.totalMedicines': 'Total Medicines',
      'dashboard.totalSales': 'Total Sales',
      'dashboard.lowStock': 'Low Stock Items',
      'dashboard.expiringSoon': 'Expiring Soon',
      'medicine.add': 'Add Medicine',
      'medicine.edit': 'Edit Medicine',
      'medicine.delete': 'Delete Medicine',
      'medicine.search': 'Search medicines...',
      'inventory.lowStock': 'Low stock warning',
      'inventory.expired': 'Expired medicine detected',
      'sale.completed': 'Sale completed successfully',
      'sale.failed': 'Sale processing failed',
      'user.profile': 'Profile',
      'user.settings': 'Settings',
      'error.unauthorized': 'You are not authorized to perform this action',
      'error.notFound': 'The requested resource was not found',
      'error.serverError': 'An internal server error occurred',
      'error.validation': 'Validation failed',
      'error.tenantNotFound': 'Tenant not found',
    },
    ar: {
      'app.name': 'نظام إدارة الصيدلية',
      'app.welcome': 'مرحبًا بكم في نظام إدارة الصيدلية',
      'app.login': 'تسجيل الدخول',
      'app.logout': 'تسجيل الخروج',
      'dashboard.title': 'لوحة القيادة',
      'dashboard.totalMedicines': 'إجمالي الأدوية',
      'dashboard.totalSales': 'إجمالي المبيعات',
      'dashboard.lowStock': 'عناصر منخفضة المخزون',
      'dashboard.expiringSoon': 'تنتهي صلاحيتها قريبًا',
      'medicine.add': 'إضافة دواء',
      'medicine.edit': 'تعديل دواء',
      'medicine.delete': 'حذف دواء',
      'medicine.search': 'البحث عن الأدوية...',
      'inventory.lowStock': 'تحذير انخفاض المخزون',
      'inventory.expired': 'تم اكتشاف دواء منتهي الصلاحية',
      'sale.completed': 'تمت عملية البيع بنجاح',
      'sale.failed': 'فشلت معالجة البيع',
      'user.profile': 'الملف الشخصي',
      'user.settings': 'الإعدادات',
      'error.unauthorized': 'غير مصرح لك بتنفيذ هذا الإجراء',
      'error.notFound': 'المورد المطلوب غير موجود',
      'error.serverError': 'حدث خطأ داخلي في الخادم',
      'error.validation': 'فشل التحقق',
      'error.tenantNotFound': 'المستأجر غير موجود',
    },
    fr: {
      'app.name': 'Système de Gestion de Pharmacie',
      'app.welcome': 'Bienvenue au Système de Gestion de Pharmacie',
      'app.login': 'Connexion',
      'app.logout': 'Déconnexion',
      'dashboard.title': 'Tableau de Bord',
      'dashboard.totalMedicines': 'Total des Médicaments',
      'dashboard.totalSales': 'Total des Ventes',
      'dashboard.lowStock': 'Articles en Stock Faible',
      'dashboard.expiringSoon': 'Expiration Prochaine',
      'medicine.add': 'Ajouter un Médicament',
      'medicine.edit': 'Modifier le Médicament',
      'medicine.delete': 'Supprimer le Médicament',
      'medicine.search': 'Rechercher des médicaments...',
      'inventory.lowStock': 'Alerte de stock bas',
      'inventory.expired': 'Médicament expiré détecté',
      'sale.completed': 'Vente terminée avec succès',
      'sale.failed': 'Échec du traitement de la vente',
      'user.profile': 'Profil',
      'user.settings': 'Paramètres',
      'error.unauthorized': "Vous n'êtes pas autorisé à effectuer cette action",
      'error.notFound': 'La ressource demandée est introuvable',
      'error.serverError': 'Une erreur interne du serveur est survenue',
      'error.validation': 'Échec de la validation',
      'error.tenantNotFound': 'Locataire non trouvé',
    },
    es: {
      'app.name': 'Sistema de Gestión de Farmacia',
      'app.welcome': 'Bienvenido al Sistema de Gestión de Farmacia',
      'app.login': 'Iniciar Sesión',
      'app.logout': 'Cerrar Sesión',
      'dashboard.title': 'Panel de Control',
      'dashboard.totalMedicines': 'Total de Medicamentos',
      'dashboard.totalSales': 'Total de Ventas',
      'dashboard.lowStock': 'Artículos con Bajo Stock',
      'dashboard.expiringSoon': 'Próximos a Vencer',
      'medicine.add': 'Agregar Medicamento',
      'medicine.edit': 'Editar Medicamento',
      'medicine.delete': 'Eliminar Medicamento',
      'medicine.search': 'Buscar medicamentos...',
      'inventory.lowStock': 'Advertencia de stock bajo',
      'inventory.expired': 'Medicamento vencido detectado',
      'sale.completed': 'Venta completada con éxito',
      'sale.failed': 'Error al procesar la venta',
      'user.profile': 'Perfil',
      'user.settings': 'Configuración',
      'error.unauthorized': 'No está autorizado para realizar esta acción',
      'error.notFound': 'El recurso solicitado no fue encontrado',
      'error.serverError': 'Ocurrió un error interno del servidor',
      'error.validation': 'Validación fallida',
      'error.tenantNotFound': 'Inquilino no encontrado',
    },
  };

  for (const trans of defaultTranslations) {
    const key = await prisma.translationKey.upsert({
      where: { key: trans.key },
      create: trans,
      update: { namespace: trans.namespace },
    });

    for (const [langCode, langValues] of Object.entries(translationValues)) {
      if (langValues[trans.key] && createdLanguages[langCode]) {
        await prisma.translation.upsert({
          where: {
            translationKeyId_languageId_tenantId: {
              translationKeyId: key.id,
              languageId: createdLanguages[langCode],
              tenantId: null,
            },
          },
          create: {
            translationKeyId: key.id,
            languageId: createdLanguages[langCode],
            tenantId: null,
            value: langValues[trans.key],
          },
          update: { value: langValues[trans.key] },
        });
      }
    }
  }
  console.log(`  Translation keys: ${defaultTranslations.length} with 4 languages`);

  // Tenant-language associations
  for (const langId of Object.values(createdLanguages)) {
    await prisma.tenantLanguage.upsert({
      where: { tenantId_languageId: { tenantId: tenant.id, languageId: langId } },
      create: { tenantId: tenant.id, languageId: langId, isActive: true },
      update: {},
    });
  }
  console.log('  Tenant languages assigned');

  // Subscription plans
  const plans = [
    {
      name: 'FREE',
      description: 'Free plan for small pharmacies',
      price: 0,
      currency: 'USD',
      interval: 'monthly',
      features: { medicines: 100, branches: 1, warehouses: 1, users: 1, reports: false, exports: false, api: false },
      maxUsers: 1,
      maxBranches: 1,
      maxWarehouses: 1,
      isActive: true,
    },
    {
      name: 'STARTER',
      description: 'Starter plan for growing pharmacies',
      price: 29.99,
      currency: 'USD',
      interval: 'monthly',
      features: { medicines: 1000, branches: 3, warehouses: 3, users: 5, reports: true, exports: true, api: false },
      maxUsers: 5,
      maxBranches: 3,
      maxWarehouses: 3,
      isActive: true,
    },
    {
      name: 'PROFESSIONAL',
      description: 'Professional plan for established pharmacies',
      price: 79.99,
      currency: 'USD',
      interval: 'monthly',
      features: { medicines: 10000, branches: 10, warehouses: 20, users: 20, reports: true, exports: true, api: true, whiteLabel: true },
      maxUsers: 20,
      maxBranches: 10,
      maxWarehouses: 20,
      isActive: true,
    },
    {
      name: 'ENTERPRISE',
      description: 'Enterprise plan for pharmacy chains',
      price: 199.99,
      currency: 'USD',
      interval: 'monthly',
      features: { medicines: 'unlimited', branches: 'unlimited', warehouses: 'unlimited', users: 'unlimited', reports: true, exports: true, api: true, whiteLabel: true, prioritySupport: true, customIntegrations: true },
      maxUsers: 999,
      maxBranches: 999,
      maxWarehouses: 999,
      isActive: true,
    },
  ];

  for (const plan of plans) {
    await prisma.subscriptionPlan.upsert({
      where: { name: plan.name },
      create: plan,
      update: {
        price: plan.price,
        maxUsers: plan.maxUsers,
        maxBranches: plan.maxBranches,
        maxWarehouses: plan.maxWarehouses,
      },
    });
  }
  console.log(`  Subscription plans: ${plans.length}`);

  console.log('✅ Seed completed successfully!');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
