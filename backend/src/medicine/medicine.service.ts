import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateMedicineDto } from './dto/create-medicine.dto';
import { UpdateMedicineDto } from './dto/update-medicine.dto';
import { MedicineQueryDto } from './dto/medicine-query.dto';
import { PaginatedResult } from '../common/types';
import { Prisma } from '@prisma/client';
import * as crypto from 'crypto';

@Injectable()
export class MedicineService {
  private readonly logger = new Logger(MedicineService.name);

  constructor(private prisma: PrismaService) {}

  async findAll(
    query: MedicineQueryDto,
    tenantId: string,
  ): Promise<PaginatedResult<any>> {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const skip = (page - 1) * limit;

    const where: Prisma.MedicineCatalogWhereInput = {
      tenantId,
      deletedAt: null,
    };

    if (query.search) {
      const search = query.search;
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { genericName: { contains: search, mode: 'insensitive' } },
        { barcode: { contains: search, mode: 'insensitive' } },
        { manufacturer: { name: { contains: search, mode: 'insensitive' } } },
        { category: { name: { contains: search, mode: 'insensitive' } } },
      ];
    }

    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.manufacturerId) where.manufacturerId = query.manufacturerId;
    if (query.dosageForm) where.dosageForm = query.dosageForm;
    if (query.strength) where.strength = query.strength;
    if (query.isActive !== undefined) where.isActive = query.isActive;

    const allowedSortFields = [
      'name',
      'genericName',
      'dosageForm',
      'strength',
      'costPrice',
      'sellingPrice',
      'createdAt',
      'updatedAt',
    ];
    const sortBy = allowedSortFields.includes(query.sortBy ?? 'name')
      ? (query.sortBy ?? 'name')
      : 'name';
    const sortOrder = query.sortOrder === 'desc' ? 'desc' : 'asc';

    const [data, total] = await Promise.all([
      this.prisma.medicineCatalog.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        include: {
          category: {
            select: { id: true, name: true },
          },
          manufacturer: {
            select: { id: true, name: true },
          },
          _count: {
            select: { alternatives: true, inventories: true },
          },
        },
      }),
      this.prisma.medicineCatalog.count({ where }),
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

  async findById(id: string, tenantId: string) {
    const medicine = await this.prisma.medicineCatalog.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: {
        category: {
          select: { id: true, name: true, description: true },
        },
        manufacturer: {
          select: { id: true, name: true, country: true },
        },
        alternatives: {
          include: {
            alternative: {
              select: {
                id: true,
                name: true,
                genericName: true,
                dosageForm: true,
                strength: true,
              },
            },
          },
        },
        alternativeOf: {
          include: {
            medicine: {
              select: {
                id: true,
                name: true,
                genericName: true,
                dosageForm: true,
                strength: true,
              },
            },
          },
        },
        inventories: {
          include: {
            warehouse: { select: { id: true, name: true, code: true } },
            batch: {
              select: {
                id: true,
                batchNumber: true,
                expiryDate: true,
                quantityRemaining: true,
                status: true,
              },
            },
          },
        },
        batches: {
          where: { status: 'ACTIVE' },
          select: {
            id: true,
            batchNumber: true,
            expiryDate: true,
            quantityRemaining: true,
            quantityReceived: true,
            costPricePerUnit: true,
          },
        },
        _count: {
          select: {
            purchaseItems: true,
            salesItems: true,
            inventories: true,
          },
        },
      },
    });

    if (!medicine) {
      throw new NotFoundException('Medicine not found');
    }

    const inventorySummary = medicine.inventories.reduce(
      (acc, inv) => {
        const whName = inv.warehouse?.name ?? 'Unknown';
        if (!acc[whName]) {
          acc[whName] = { quantity: 0, reserved: 0, damaged: 0 };
        }
        acc[whName].quantity += Number(inv.quantity);
        acc[whName].reserved += Number(inv.reservedQuantity);
        acc[whName].damaged += Number(inv.damagedQuantity);
        return acc;
      },
      {} as Record<string, { quantity: number; reserved: number; damaged: number }>,
    );

    return { ...medicine, inventorySummary };
  }

  async findByBarcode(barcode: string, tenantId: string) {
    const medicine = await this.prisma.medicineCatalog.findFirst({
      where: { barcode, tenantId, deletedAt: null },
      include: {
        category: { select: { id: true, name: true } },
        manufacturer: { select: { id: true, name: true } },
      },
    });

    if (!medicine) {
      throw new NotFoundException('Medicine not found for this barcode');
    }

    return medicine;
  }

  async searchMedicines(search: string, tenantId: string) {
    if (!search || search.length < 1) {
      return [];
    }

    const results = await this.prisma.medicineCatalog.findMany({
      where: {
        tenantId,
        deletedAt: null,
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { genericName: { contains: search, mode: 'insensitive' } },
          { barcode: { contains: search, mode: 'insensitive' } },
          { manufacturer: { name: { contains: search, mode: 'insensitive' } } },
          { category: { name: { contains: search, mode: 'insensitive' } } },
          { dosageForm: { contains: search, mode: 'insensitive' } },
          { hsCode: { contains: search, mode: 'insensitive' } },
        ],
      },
      take: 20,
      orderBy: [
        { name: 'asc' },
      ],
      include: {
        category: { select: { id: true, name: true } },
        manufacturer: { select: { id: true, name: true } },
      },
    });

    return results;
  }

  async findAlternatives(id: string, tenantId: string) {
    const medicine = await this.prisma.medicineCatalog.findFirst({
      where: { id, tenantId, deletedAt: null },
    });

    if (!medicine) {
      throw new NotFoundException('Medicine not found');
    }

    const alternatives = await this.prisma.medicineAlternative.findMany({
      where: { medicineId: id, tenantId },
      include: {
        alternative: {
          select: {
            id: true,
            name: true,
            genericName: true,
            dosageForm: true,
            strength: true,
            barcode: true,
            manufacturer: { select: { id: true, name: true } },
          },
        },
      },
    });

    return alternatives;
  }

  async findDuplicates(tenantId: string) {
    const medicines = await this.prisma.medicineCatalog.findMany({
      where: { tenantId, deletedAt: null },
      select: {
        id: true,
        name: true,
        genericName: true,
        barcode: true,
        dosageForm: true,
        strength: true,
        manufacturer: { select: { id: true, name: true } },
      },
    });

    const duplicates: {
      type: 'similar_name' | 'same_barcode' | 'same_generic';
      medicines: any[];
    }[] = [];

    const barcodeMap = new Map<string, any[]>();
    for (const med of medicines) {
      if (med.barcode) {
        const existing = barcodeMap.get(med.barcode) || [];
        existing.push(med);
        barcodeMap.set(med.barcode, existing);
      }
    }
    for (const [barcode, meds] of barcodeMap) {
      if (meds.length > 1) {
        duplicates.push({ type: 'same_barcode', medicines: meds });
      }
    }

    const nameLowerMap = new Map<string, any[]>();
    for (const med of medicines) {
      const key = med.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      const existing = nameLowerMap.get(key) || [];
      existing.push(med);
      nameLowerMap.set(key, existing);
    }
    for (const [, meds] of nameLowerMap) {
      if (meds.length > 1 && !duplicates.some((d) => d.type === 'same_barcode' && d.medicines.some((m: any) => meds.includes(m)))) {
        duplicates.push({ type: 'similar_name', medicines: meds });
      }
    }

    const genericMap = new Map<string, any[]>();
    for (const med of medicines) {
      if (med.genericName) {
        const key = med.genericName.toLowerCase();
        const existing = genericMap.get(key) || [];
        existing.push(med);
        genericMap.set(key, existing);
      }
    }
    for (const [, meds] of genericMap) {
      if (meds.length > 1 && !duplicates.some((d) => d.medicines.some((m: any) => meds.includes(m)))) {
        duplicates.push({ type: 'same_generic', medicines: meds });
      }
    }

    return { duplicates, totalDuplicateGroups: duplicates.length };
  }

  async create(dto: CreateMedicineDto, tenantId: string) {
    const existing = await this.prisma.medicineCatalog.findFirst({
      where: {
        tenantId,
        name: dto.name,
        deletedAt: null,
      },
    });

    if (existing) {
      throw new ConflictException('Medicine with this name already exists in your catalog');
    }

    if (dto.barcode) {
      const barcodeExists = await this.prisma.medicineCatalog.findFirst({
        where: {
          tenantId,
          barcode: dto.barcode,
          deletedAt: null,
        },
      });
      if (barcodeExists) {
        throw new ConflictException('Medicine with this barcode already exists');
      }
    }

    const barcode = dto.barcode || this.generateBarcode(tenantId);

    const data: Prisma.MedicineCatalogCreateInput = {
      name: dto.name,
      genericName: dto.genericName,
      description: dto.description,
      barcode,
      qrCode: dto.qrCode,
      hsCode: dto.hsCode,
      unitOfMeasure: dto.unitOfMeasure,
      packageSize: dto.packageSize,
      dosageForm: dto.dosageForm,
      strength: dto.strength,
      strengthUnit: dto.strengthUnit,
      composition: dto.composition,
      sideEffects: dto.sideEffects,
      contraindications: dto.contraindications,
      storageInstructions: dto.storageInstructions,
      storageTemperatureMin: dto.storageTemperatureMin,
      storageTemperatureMax: dto.storageTemperatureMax,
      requiresRefrigeration: dto.requiresRefrigeration ?? false,
      isControlledSubstance: dto.isControlledSubstance ?? false,
      isPrescriptionRequired: dto.isPrescriptionRequired ?? false,
      isActive: dto.isActive ?? true,
      costPrice: dto.costPrice ?? 0,
      sellingPrice: dto.sellingPrice ?? 0,
      wholesalePrice: dto.wholesalePrice ?? 0,
      mrp: dto.mrp,
      reorderLevel: dto.reorderLevel ?? 0,
      reorderQuantity: dto.reorderQuantity ?? 0,
      minStockLevel: dto.minStockLevel ?? 0,
      maxStockLevel: dto.maxStockLevel ?? 0,
      images: dto.images,
      metadata: dto.metadata,
      tenant: { connect: { id: tenantId } },
    };

    if (dto.categoryId) {
      data.category = { connect: { id: dto.categoryId } };
    }

    if (dto.manufacturerId) {
      data.manufacturer = { connect: { id: dto.manufacturerId } };
    }

    const medicine = await this.prisma.medicineCatalog.create({ data });

    this.logger.log(`Medicine '${dto.name}' created in tenant ${tenantId}`);
    return medicine;
  }

  async update(id: string, dto: UpdateMedicineDto, tenantId: string) {
    const medicine = await this.prisma.medicineCatalog.findFirst({
      where: { id, tenantId, deletedAt: null },
    });

    if (!medicine) {
      throw new NotFoundException('Medicine not found');
    }

    if (dto.name && dto.name !== medicine.name) {
      const existing = await this.prisma.medicineCatalog.findFirst({
        where: { name: dto.name, tenantId, deletedAt: null, id: { not: id } },
      });
      if (existing) {
        throw new ConflictException('Medicine with this name already exists');
      }
    }

    if (dto.barcode && dto.barcode !== medicine.barcode) {
      const barcodeExists = await this.prisma.medicineCatalog.findFirst({
        where: { barcode: dto.barcode, tenantId, deletedAt: null, id: { not: id } },
      });
      if (barcodeExists) {
        throw new ConflictException('Medicine with this barcode already exists');
      }
    }

    const data: Prisma.MedicineCatalogUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.genericName !== undefined) data.genericName = dto.genericName;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.barcode !== undefined) data.barcode = dto.barcode;
    if (dto.qrCode !== undefined) data.qrCode = dto.qrCode;
    if (dto.hsCode !== undefined) data.hsCode = dto.hsCode;
    if (dto.unitOfMeasure !== undefined) data.unitOfMeasure = dto.unitOfMeasure;
    if (dto.packageSize !== undefined) data.packageSize = dto.packageSize;
    if (dto.dosageForm !== undefined) data.dosageForm = dto.dosageForm;
    if (dto.strength !== undefined) data.strength = dto.strength;
    if (dto.strengthUnit !== undefined) data.strengthUnit = dto.strengthUnit;
    if (dto.composition !== undefined) data.composition = dto.composition;
    if (dto.sideEffects !== undefined) data.sideEffects = dto.sideEffects;
    if (dto.contraindications !== undefined) data.contraindications = dto.contraindications;
    if (dto.storageInstructions !== undefined) data.storageInstructions = dto.storageInstructions;
    if (dto.storageTemperatureMin !== undefined) data.storageTemperatureMin = dto.storageTemperatureMin;
    if (dto.storageTemperatureMax !== undefined) data.storageTemperatureMax = dto.storageTemperatureMax;
    if (dto.requiresRefrigeration !== undefined) data.requiresRefrigeration = dto.requiresRefrigeration;
    if (dto.isControlledSubstance !== undefined) data.isControlledSubstance = dto.isControlledSubstance;
    if (dto.isPrescriptionRequired !== undefined) data.isPrescriptionRequired = dto.isPrescriptionRequired;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    if (dto.costPrice !== undefined) data.costPrice = dto.costPrice;
    if (dto.sellingPrice !== undefined) data.sellingPrice = dto.sellingPrice;
    if (dto.wholesalePrice !== undefined) data.wholesalePrice = dto.wholesalePrice;
    if (dto.mrp !== undefined) data.mrp = dto.mrp;
    if (dto.reorderLevel !== undefined) data.reorderLevel = dto.reorderLevel;
    if (dto.reorderQuantity !== undefined) data.reorderQuantity = dto.reorderQuantity;
    if (dto.minStockLevel !== undefined) data.minStockLevel = dto.minStockLevel;
    if (dto.maxStockLevel !== undefined) data.maxStockLevel = dto.maxStockLevel;
    if (dto.images !== undefined) data.images = dto.images;
    if (dto.metadata !== undefined) data.metadata = dto.metadata;

    if (dto.categoryId !== undefined) {
      data.category = dto.categoryId
        ? { connect: { id: dto.categoryId } }
        : { disconnect: true };
    }

    if (dto.manufacturerId !== undefined) {
      data.manufacturer = dto.manufacturerId
        ? { connect: { id: dto.manufacturerId } }
        : { disconnect: true };
    }

    return this.prisma.medicineCatalog.update({
      where: { id },
      data,
      include: {
        category: { select: { id: true, name: true } },
        manufacturer: { select: { id: true, name: true } },
      },
    });
  }

  async delete(id: string, tenantId: string) {
    const medicine = await this.prisma.medicineCatalog.findFirst({
      where: { id, tenantId, deletedAt: null },
    });

    if (!medicine) {
      throw new NotFoundException('Medicine not found');
    }

    await this.prisma.medicineCatalog.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
    });

    this.logger.log(`Medicine '${medicine.name}' soft-deleted in tenant ${tenantId}`);
    return { id, deleted: true };
  }

  async bulkCreate(
    medicines: CreateMedicineDto[],
    tenantId: string,
  ) {
    if (!medicines.length) {
      throw new BadRequestException('No medicines provided');
    }

    const results = [];
    const errors = [];

    for (const dto of medicines) {
      try {
        const medicine = await this.create(dto, tenantId);
        results.push(medicine);
      } catch (error) {
        errors.push({
          name: dto.name,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }

    return {
      created: results,
      errors,
      totalSubmitted: medicines.length,
      totalCreated: results.length,
      totalFailed: errors.length,
    };
  }

  async getCategories(tenantId: string) {
    const categories = await this.prisma.medicineCategory.findMany({
      where: { tenantId },
      select: {
        id: true,
        name: true,
        description: true,
        slug: true,
        isActive: true,
        _count: { select: { medicines: true } },
      },
      orderBy: { name: 'asc' },
    });

    return categories;
  }

  async getStats(tenantId: string) {
    const [total, active, inactive, byCategory] = await Promise.all([
      this.prisma.medicineCatalog.count({
        where: { tenantId, deletedAt: null },
      }),
      this.prisma.medicineCatalog.count({
        where: { tenantId, deletedAt: null, isActive: true },
      }),
      this.prisma.medicineCatalog.count({
        where: { tenantId, deletedAt: null, isActive: false },
      }),
      this.prisma.medicineCategory.findMany({
        where: { tenantId },
        select: {
          id: true,
          name: true,
          _count: { select: { medicines: true } },
        },
      }),
    ]);

    return {
      totalMedicines: total,
      active,
      inactive,
      byCategory: byCategory.map((cat) => ({
        categoryId: cat.id,
        categoryName: cat.name,
        count: cat._count.medicines,
      })),
    };
  }

  async suggestAlternatives(medicineId: string, tenantId: string) {
    const medicine = await this.prisma.medicineCatalog.findFirst({
      where: { id: medicineId, tenantId, deletedAt: null },
    });

    if (!medicine) {
      throw new NotFoundException('Medicine not found');
    }

    const existingAlternativeIds = (
      await this.prisma.medicineAlternative.findMany({
        where: { medicineId, tenantId },
        select: { alternativeMedicineId: true },
      })
    ).map((a) => a.alternativeMedicineId);

    const excludeIds = [medicineId, ...existingAlternativeIds];

    const suggestions = await this.prisma.medicineCatalog.findMany({
      where: {
        tenantId,
        deletedAt: null,
        id: { notIn: excludeIds },
        OR: [
          ...(medicine.categoryId
            ? [{ categoryId: medicine.categoryId }]
            : []),
          ...(medicine.genericName
            ? [{ genericName: { contains: medicine.genericName.split(' ')[0], mode: 'insensitive' as const } }]
            : []),
          ...(medicine.dosageForm
            ? [{ dosageForm: medicine.dosageForm }]
            : []),
          ...(medicine.strength
            ? [{ strength: medicine.strength }]
            : []),
        ].filter(Boolean),
      },
      take: 10,
      orderBy: [{ name: 'asc' }],
      select: {
        id: true,
        name: true,
        genericName: true,
        dosageForm: true,
        strength: true,
        barcode: true,
        manufacturer: { select: { id: true, name: true } },
        category: { select: { id: true, name: true } },
      },
    });

    const scored = suggestions.map((s) => {
      let score = 0;
      if (medicine.categoryId && s.category?.id === medicine.categoryId) score += 3;
      if (medicine.genericName && s.genericName) {
        const medParts = medicine.genericName.toLowerCase().split(/\s+/);
        const sParts = s.genericName.toLowerCase().split(/\s+/);
        const common = medParts.filter((p) => sParts.includes(p));
        score += common.length * 2;
      }
      if (medicine.dosageForm && s.dosageForm === medicine.dosageForm) score += 1;
      if (medicine.strength && s.strength === medicine.strength) score += 1;
      return { ...s, relevanceScore: score };
    });

    scored.sort((a, b) => b.relevanceScore - a.relevanceScore);

    return scored;
  }

  async addAlternative(
    medicineId: string,
    alternativeMedicineId: string,
    relationshipType: string,
    notes: string | undefined,
    tenantId: string,
  ) {
    const [medicine, alternative] = await Promise.all([
      this.prisma.medicineCatalog.findFirst({
        where: { id: medicineId, tenantId, deletedAt: null },
      }),
      this.prisma.medicineCatalog.findFirst({
        where: { id: alternativeMedicineId, tenantId, deletedAt: null },
      }),
    ]);

    if (!medicine) throw new NotFoundException('Medicine not found');
    if (!alternative) throw new NotFoundException('Alternative medicine not found');
    if (medicineId === alternativeMedicineId) {
      throw new BadRequestException('A medicine cannot be an alternative to itself');
    }

    const existing = await this.prisma.medicineAlternative.findFirst({
      where: { medicineId, alternativeMedicineId, tenantId },
    });

    if (existing) {
      throw new ConflictException('This alternative relationship already exists');
    }

    return this.prisma.medicineAlternative.create({
      data: {
        medicine: { connect: { id: medicineId } },
        alternative: { connect: { id: alternativeMedicineId } },
        relationshipType: relationshipType || 'SUBSTITUTE',
        notes,
        tenant: { connect: { id: tenantId } },
      },
      include: {
        alternative: {
          select: { id: true, name: true, genericName: true, dosageForm: true, strength: true },
        },
      },
    });
  }

  async removeAlternative(medicineId: string, alternativeId: string, tenantId: string) {
    const alternative = await this.prisma.medicineAlternative.findFirst({
      where: { medicineId, id: alternativeId, tenantId },
    });

    if (!alternative) {
      throw new NotFoundException('Alternative relationship not found');
    }

    await this.prisma.medicineAlternative.delete({
      where: { id: alternativeId },
    });

    return { id: alternativeId, removed: true };
  }

  private generateBarcode(tenantId: string): string {
    const prefix = 'MED';
    const timestamp = Date.now().toString(36).toUpperCase();
    const random = crypto.randomBytes(3).toString('hex').toUpperCase();
    return `${prefix}-${timestamp}-${random}`;
  }
}
