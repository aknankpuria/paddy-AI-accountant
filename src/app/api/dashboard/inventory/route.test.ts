import { GET } from './route';
import { prisma } from '@/lib/prisma';
import { InventoryItemType } from '@prisma/client';

describe('GET /api/dashboard/inventory', () => {
  beforeEach(async () => {
    await prisma.journalEntry.deleteMany({});
    await prisma.transaction.deleteMany({});
    await prisma.stockMovement.deleteMany({});
    await prisma.inventoryItem.deleteMany({});
    await prisma.account.deleteMany({}); // Clear accounts before each test

    await prisma.inventoryItem.createMany({
      data: [
        { name: 'Paddy - Sona Masuri', itemType: InventoryItemType.PADDY, unit: 'bags', currentStock: 500, weightPerUnit: 37.5 },
        { name: 'Rice Bran', itemType: InventoryItemType.RICE_BRAN, unit: 'bags', currentStock: 100 },
        { name: 'Rice (Pakki Bharti)', itemType: InventoryItemType.RICE_PAKKI, unit: 'kg', currentStock: 1200 },
      ],
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('should return all inventory items sorted by name', async () => {
    const response = await GET();
    const inventory = await response.json();

    expect(response.status).toBe(200);
    expect(inventory).toHaveLength(3);
    expect(inventory[0].name).toBe('Paddy - Sona Masuri'); // Sorted alphabetically
    expect(inventory[1].name).toBe('Rice (Pakki Bharti)');
    expect(inventory[2].name).toBe('Rice Bran');

    expect(inventory[0].currentStock.toNumber()).toBe(500);
    expect(inventory[0].itemType).toBe(InventoryItemType.PADDY);
  });

  it('should return an empty array if no inventory items exist', async () => {
    await prisma.inventoryItem.deleteMany({}); // Clear all items

    const response = await GET();
    const inventory = await response.json();

    expect(response.status).toBe(200);
    expect(inventory).toHaveLength(0);
  });
});