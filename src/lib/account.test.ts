import { prisma } from './prisma'; // Import our Prisma client
import { AccountType } from "../generated/prisma";

describe('Account Model', () => {
  // Clear the database before each test to ensure a clean state
  beforeEach(async () => {
    await prisma.journalEntry.deleteMany({});
    await prisma.transaction.deleteMany({});
    await prisma.stockMovement.deleteMany({});
    await prisma.inventoryItem.deleteMany({});
    await prisma.account.deleteMany({});
  });

  // Disconnect Prisma after all tests are done
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('should create a new account', async () => {
    const account = await prisma.account.create({
      data: {
        name: 'Cash',
        type: AccountType.ASSET,
        currentBalance: 1000.00,
      },
    });

    expect(account).toBeDefined();
    expect(account.name).toBe('Cash');
    expect(account.type).toBe(AccountType.ASSET);
    expect(account.currentBalance.toNumber()).toBe(1000.00); // Convert Decimal to number for comparison
  });

  it('should not allow duplicate account names', async () => {
    await prisma.account.create({
      data: {
        name: 'Bank Account',
        type: AccountType.ASSET,
      },
    });

    await expect(
      prisma.account.create({
        data: {
          name: 'Bank Account',
          type: AccountType.ASSET,
        },
      })
    ).rejects.toThrow(); // Expect a unique constraint error
  });

  it('should retrieve an account by ID', async () => {
    const createdAccount = await prisma.account.create({
      data: {
        name: 'Accounts Payable',
        type: AccountType.LIABILITY,
      },
    });

    const foundAccount = await prisma.account.findUnique({
      where: { id: createdAccount.id },
    });

    expect(foundAccount).toBeDefined();
    expect(foundAccount?.name).toBe('Accounts Payable');
  });
});