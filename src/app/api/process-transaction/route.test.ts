import { POST } from './route'; // Import the POST handler
import { prisma } from '@/lib/prisma';
import { AccountType, InventoryItemType } from '@prisma/client';
import { generateContent, SYSTEM_INSTRUCTIONS } from '@/lib/gemini'; // Import original for mocking
import { mockDeep } from 'jest-mock-extended';

// Mock the entire @google/generative-ai module to control its output
jest.mock('@/lib/gemini', () => ({
  ...jest.requireActual('@/lib/gemini'), // Keep actual types/interfaces
  generateContent: jest.fn(), // Mock the generateContent function
  SYSTEM_INSTRUCTIONS: jest.requireActual('@/lib/gemini').SYSTEM_INSTRUCTIONS, // Keep system instructions
}));

const mockedGenerateContent = generateContent as jest.MockedFunction<typeof generateContent>;


describe('POST /api/process-transaction', () => {
  beforeEach(async () => {
    // Clear the database before each test
    await prisma.journalEntry.deleteMany({});
    await prisma.transaction.deleteMany({});
    await prisma.stockMovement.deleteMany({});
    await prisma.inventoryItem.deleteMany({});
    await prisma.account.deleteMany({});

    // Reset all mocks
    mockedGenerateContent.mockClear();

    // Create some initial accounts for testing
    await prisma.account.createMany({
      data: [
        { name: 'Cash', type: AccountType.ASSET, currentBalance: 50000 },
        { name: 'Paddy Inventory', type: AccountType.ASSET, currentBalance: 0 },
        { name: 'Ajay (Accounts Payable)', type: AccountType.LIABILITY, currentBalance: 0 },
        { name: 'Rice Bran Sales', type: AccountType.REVENUE, currentBalance: 0 },
        { name: 'Rice Bran Inventory', type: AccountType.ASSET, currentBalance: 0 },
      ],
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('should process a "bought paddy on credit" transaction', async () => {
    const transactionText = 'Bought 100 bags paddy from Ajay on credit for ₹150,000';

    // Mock Gemini's response
    mockedGenerateContent.mockResolvedValueOnce(
      JSON.stringify({
        description: 'Bought 100 bags paddy from Ajay on credit',
        accountingEntries: [
          { accountName: 'Paddy Inventory', entryType: 'DEBIT', amount: 150000, accountType: 'ASSET' },
          { accountName: 'Ajay (Accounts Payable)', entryType: 'CREDIT', amount: 150000, accountType: 'LIABILITY' },
        ],
        inventoryChanges: [
          { itemName: 'Paddy', itemType: 'PADDY', unit: 'bags', quantityChange: 100, weightPerUnit: 37.5 },
        ],
      })
    );

    // Mimic Next.js Request object
    const mockRequest = {
      json: async () => ({ transactionText }),
    } as Request;

    const response = await POST(mockRequest);
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result.message).toBe('Transaction processed successfully');
    expect(result.transactionId).toBeDefined();

    // Verify database changes
    const paddyAccount = await prisma.account.findUnique({ where: { name: 'Paddy Inventory' } });
    const ajayAccount = await prisma.account.findUnique({ where: { name: 'Ajay (Accounts Payable)' } });
    const cashAccount = await prisma.account.findUnique({ where: { name: 'Cash' } }); // Should be unchanged

    expect(paddyAccount?.currentBalance.toNumber()).toBe(150000);
    expect(ajayAccount?.currentBalance.toNumber()).toBe(150000); // Payable increases
    expect(cashAccount?.currentBalance.toNumber()).toBe(50000); // No change to cash

    const paddyItem = await prisma.inventoryItem.findUnique({ where: { name: 'Paddy' } });
    expect(paddyItem?.currentStock.toNumber()).toBe(100);
    expect(paddyItem?.weightPerUnit?.toNumber()).toBe(37.5);

    const journalEntries = await prisma.journalEntry.findMany({ where: { transactionId: result.transactionId } });
    expect(journalEntries).toHaveLength(2);
    expect(journalEntries.some(e => e.entryType === 'DEBIT' && e.amount.toNumber() === 150000)).toBe(true);
    expect(journalEntries.some(e => e.entryType === 'CREDIT' && e.amount.toNumber() === 150000)).toBe(true);

    const stockMovements = await prisma.stockMovement.findMany({ where: { reference: result.transactionId } });
    expect(stockMovements).toHaveLength(1);
    expect(stockMovements[0].quantity.toNumber()).toBe(100);
    expect(stockMovements[0].movementType).toBe('RECEIPT');
  });

  it('should process a "sold rice bran for cash" transaction', async () => {
    // Ensure Rice Bran Inventory exists for pre-existing stock
    await prisma.inventoryItem.create({
      data: {
        name: 'Rice Bran',
        itemType: InventoryItemType.RICE_BRAN,
        unit: 'bags',
        currentStock: 100,
      },
    });

    const transactionText = 'Sold 50 bags rice bran for cash ₹25,000';

    mockedGenerateContent.mockResolvedValueOnce(
      JSON.stringify({
        description: 'Sold 50 bags rice bran for cash',
        accountingEntries: [
          { accountName: 'Cash', entryType: 'DEBIT', amount: 25000, accountType: 'ASSET' },
          { accountName: 'Rice Bran Sales', entryType: 'CREDIT', amount: 25000, accountType: 'REVENUE' },
        ],
        inventoryChanges: [
          { itemName: 'Rice Bran', itemType: 'RICE_BRAN', unit: 'bags', quantityChange: -50 },
        ],
      })
    );

    const mockRequest = {
      json: async () => ({ transactionText }),
    } as Request;

    const response = await POST(mockRequest);
    const result = await response.json();

    expect(response.status).toBe(200);

    // Verify database changes
    const cashAccount = await prisma.account.findUnique({ where: { name: 'Cash' } });
    const riceBranSalesAccount = await prisma.account.findUnique({ where: { name: 'Rice Bran Sales' } });
    const riceBranItem = await prisma.inventoryItem.findUnique({ where: { name: 'Rice Bran' } });

    expect(cashAccount?.currentBalance.toNumber()).toBe(50000 + 25000); // Initial + Sale
    expect(riceBranSalesAccount?.currentBalance.toNumber()).toBe(25000);
    expect(riceBranItem?.currentStock.toNumber()).toBe(100 - 50);

    const stockMovements = await prisma.stockMovement.findMany({ where: { reference: result.transactionId } });
    expect(stockMovements).toHaveLength(1);
    expect(stockMovements[0].quantity.toNumber()).toBe(-50);
    expect(stockMovements[0].movementType).toBe('ISSUE');
  });

  it('should handle missing transaction text gracefully', async () => {
    const mockRequest = {
      json: async () => ({}),
    } as Request;

    const response = await POST(mockRequest);
    const result = await response.json();

    expect(response.status).toBe(400);
    expect(result.error).toBe('Transaction text is required');
  });

  it('should handle invalid JSON response from Gemini', async () => {
    const transactionText = 'some invalid input';
    mockedGenerateContent.mockResolvedValueOnce('{"description": "invalid json", "accountingEntries": [ INVALID_FORMAT }');

    const mockRequest = {
      json: async () => ({ transactionText }),
    } as Request;

    const response = await POST(mockRequest);
    const result = await response.json();

    expect(response.status).toBe(500);
    expect(result.error).toContain('Failed to parse AI response into JSON');
  });

  it('should create new accounts if they do not exist', async () => {
    const transactionText = 'Paid rent 1000 cash';

    mockedGenerateContent.mockResolvedValueOnce(
      JSON.stringify({
        description: 'Paid rent from cash',
        accountingEntries: [
          { accountName: 'Rent Expense', entryType: 'DEBIT', amount: 1000, accountType: 'EXPENSE' },
          { accountName: 'Cash', entryType: 'CREDIT', amount: 1000, accountType: 'ASSET' },
        ],
        inventoryChanges: [],
      })
    );

    const mockRequest = { json: async () => ({ transactionText }) } as Request;
    const response = await POST(mockRequest);
    const result = await response.json();

    expect(response.status).toBe(200);

    const rentExpenseAccount = await prisma.account.findUnique({ where: { name: 'Rent Expense' } });
    expect(rentExpenseAccount).toBeDefined();
    expect(rentExpenseAccount?.type).toBe(AccountType.EXPENSE);
    expect(rentExpenseAccount?.currentBalance.toNumber()).toBe(1000);

    const cashAccount = await prisma.account.findUnique({ where: { name: 'Cash' } });
    expect(cashAccount?.currentBalance.toNumber()).toBe(50000 - 1000);
  });
});