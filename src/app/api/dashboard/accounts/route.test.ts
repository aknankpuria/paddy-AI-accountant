import { GET } from './route';
import { prisma } from '@/lib/prisma';
import { AccountType } from '@prisma/client';

describe('GET /api/dashboard/accounts', () => {
  beforeEach(async () => {
    await prisma.journalEntry.deleteMany({});
    await prisma.transaction.deleteMany({});
    await prisma.stockMovement.deleteMany({});
    await prisma.inventoryItem.deleteMany({});
    await prisma.account.deleteMany({}); // Clear accounts before each test

    await prisma.account.createMany({
      data: [
        { name: 'Cash', type: AccountType.ASSET, currentBalance: 1000 },
        { name: 'Bank', type: AccountType.ASSET, currentBalance: 5000 },
        { name: 'Accounts Payable', type: AccountType.LIABILITY, currentBalance: 2000 },
      ],
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('should return all accounts sorted by name', async () => {
    const response = await GET();
    const accounts = await response.json();

    expect(response.status).toBe(200);
    expect(accounts).toHaveLength(3);
    expect(accounts[0].name).toBe('Accounts Payable'); // Sorted alphabetically
    expect(accounts[1].name).toBe('Bank');
    expect(accounts[2].name).toBe('Cash');

    expect(accounts[0].currentBalance.toNumber()).toBe(2000);
  });

  it('should return an empty array if no accounts exist', async () => {
    await prisma.account.deleteMany({}); // Clear all accounts

    const response = await GET();
    const accounts = await response.json();

    expect(response.status).toBe(200);
    expect(accounts).toHaveLength(0);
  });
});