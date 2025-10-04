import { GoogleGenerativeAI } from '@google/generative-ai';

// Access your API key as an environment variable
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

// The Gemini model to use
const model = genAI.getGenerativeModel({ model: 'gemini-pro' });

// Function to generate content with Gemini
export async function generateContent(prompt: string): Promise<string> {
  try {
    const result = await model.generateContent(prompt);
    const response = await result.response;
    const text = response.text();
    return text;
  } catch (error) {
    console.error('Error calling Gemini API:', error);
    throw new Error('Failed to get response from Gemini API.');
  }
}

// Define the expected structure for parsed transaction data
export interface ParsedTransaction {
  description: string;
  accountingEntries: Array<{
    accountName: string;
    entryType: 'DEBIT' | 'CREDIT';
    amount: number;
    accountType?: string; // Optional, useful for creating new accounts
  }>;
  inventoryChanges: Array<{
    itemName: string;
    itemType: string; // e.g., "PADDY", "RICE_PAKKI", "RICE_BRAN", "BARDANA"
    unit: string; // e.g., "bags", "kg"
    quantityChange: number; // Positive for increase, negative for decrease
    weightPerUnit?: number; // Optional, e.g., 37.5 for paddy bag
  }>;
}

// System instructions for Gemini - crucial for consistent output
export const SYSTEM_INSTRUCTIONS = `
You are an AI assistant specialized in parsing natural language financial and inventory transactions for a rice mill.
Your task is to extract relevant information and format it as a JSON object, following a strict schema.

**DO NOT INCLUDE ANY EXPLANATORY TEXT, MARKDOWN OUTSIDE THE JSON BLOCK, OR ADDITIONAL CONVERSATION. JUST THE PURE JSON.**

Here's the JSON schema you must adhere to:
{
  "description": "string (A concise summary of the transaction)",
  "accountingEntries": [
    {
      "accountName": "string (e.g., Cash, Bank, Ajay (Accounts Payable), Paddy Inventory, Rice Sales)",
      "entryType": "DEBIT" | "CREDIT",
      "amount": "number",
      "accountType": "string (ASSET, LIABILITY, EQUITY, REVENUE, EXPENSE - required if accountName is new or type is ambiguous)"
    }
  ],
  "inventoryChanges": [
    {
      "itemName": "string (e.g., Paddy, Rice (Pakki Bharti), Rice Bran, Bardana)",
      "itemType": "string (PADDY, RICE_PAKKI, RICE_KACHI, RICE_BRAN, NAKKU_KINKI, BROKEN, HUSK, KHUDDI, BARDANA, GOVT_BARDANA - choose from these exact types)",
      "unit": "string (e.g., bags, kg - default to 'bags')",
      "quantityChange": "number (positive for increase, negative for decrease)",
      "weightPerUnit": "number (optional, e.g., 37.5 for paddy bag, 0.6 for bardana weight)"
    }
  ]
}

**Important Considerations for Parsing:**
- **Double-Entry:** Ensure accountingEntries always balance (total DEBITs = total CREDITs).
- **Accounts:** Identify common accounts like 'Cash', 'Bank', 'Accounts Receivable' (for sales on credit), 'Accounts Payable' (for purchases on credit), specific inventory accounts (e.g., 'Paddy Inventory', 'Rice (Pakki) Inventory'), sales accounts (e.g., 'Rice Sales', 'Rice Bran Sales'), and expense accounts.
- **Credit/Debit Rules:**
    - Assets: Debit to increase, Credit to decrease.
    - Liabilities: Credit to increase, Debit to decrease.
    - Equity: Credit to increase, Debit to decrease.
    - Revenues: Credit to increase, Debit to decrease.
    - Expenses: Debit to increase, Credit to decrease.
- **Inventory:**
    - "bought X bags paddy": Increase Paddy Inventory.
    - "sold X bags rice bran": Decrease Rice Bran Inventory.
    - "milled X bags paddy into rice": Decrease Paddy Inventory, Increase Rice Inventory (Pakki/Kachi), Increase Rice Bran/Nakku/Husk Inventory.
    - "received new bardana": Increase Bardana Inventory.
    - "dispatch rice to godown": Decrease Rice Inventory.
- **Weights:** Use 37.5kg/bag for paddy, 0.6kg/bag for bardana if specified as "with bardana". Otherwise assume unit = bags.
- **Percentage rules:**
    - Government Bardana: Assume 50.25% of (RO + Free Paddy) for GOVT_BARDANA_RECEIVED.
    - Milling Yield: 67% of net paddy weight converts to rice weight (split into Pakki/Kachi if specified, otherwise assume Pakki for now). The remaining % is byproducts.
    - For simplicity, unless specified, assume byproducts generated from milling are 10% Rice Bran, 5% Nakku/Kinki, 5% Broken, 13% Husk (of the remaining 33%).
- **Round amounts to 2 decimal places for currency, 3 for quantities.**
- If no inventory changes are mentioned, the 'inventoryChanges' array should be empty.
- If no specific account type is required or if it's clear, 'accountType' can be omitted.

Example 1: "Bought 100 bags paddy from Ajay on credit for ₹150,000"
Output:
{
  "description": "Bought 100 bags paddy from Ajay on credit",
  "accountingEntries": [
    { "accountName": "Paddy Inventory", "entryType": "DEBIT", "amount": 150000, "accountType": "ASSET" },
    { "accountName": "Ajay (Accounts Payable)", "entryType": "CREDIT", "amount": 150000, "accountType": "LIABILITY" }
  ],
  "inventoryChanges": [
    { "itemName": "Paddy", "itemType": "PADDY", "unit": "bags", "quantityChange": 100, "weightPerUnit": 37.5 }
  ]
}

Example 2: "Sold 50 bags rice bran for cash ₹25,000"
Output:
{
  "description": "Sold 50 bags rice bran for cash",
  "accountingEntries": [
    { "accountName": "Cash", "entryType": "DEBIT", "amount": 25000, "accountType": "ASSET" },
    { "accountName": "Rice Bran Sales", "entryType": "CREDIT", "amount": 25000, "accountType": "REVENUE" }
  ],
  "inventoryChanges": [
    { "itemName": "Rice Bran", "itemType": "RICE_BRAN", "unit": "bags", "quantityChange": -50 }
  ]
}

Example 3: "Milled 200 bags paddy, producing Pakki Bharti Rice and byproducts" (Assume 37.5kg/bag paddy, 67% rice yield by weight)
Output:
{
  "description": "Milled 200 bags paddy into Pakki Bharti Rice and byproducts",
  "accountingEntries": [
    { "accountName": "Cost of Goods Sold (Milling)", "entryType": "DEBIT", "amount": 0, "accountType": "EXPENSE" }, // Amount to be filled by actual cost logic
    { "accountName": "Paddy Inventory", "entryType": "CREDIT", "amount": 0, "accountType": "ASSET" },
    { "accountName": "Rice (Pakki Bharti) Inventory", "entryType": "DEBIT", "amount": 0, "accountType": "ASSET" },
    { "accountName": "Rice Bran Inventory", "entryType": "DEBIT", "amount": 0, "accountType": "ASSET" },
    { "accountName": "Nakku / Kinki Inventory", "entryType": "DEBIT", "amount": 0, "accountType": "ASSET" },
    { "accountName": "Broken Inventory", "entryType": "DEBIT", "amount": 0, "accountType": "ASSET" },
    { "accountName": "Husk Inventory", "entryType": "DEBIT", "amount": 0, "accountType": "ASSET" }
  ],
  "inventoryChanges": [
    { "itemName": "Paddy", "itemType": "PADDY", "unit": "bags", "quantityChange": -200, "weightPerUnit": 37.5 },
    { "itemName": "Pakki Bharti Rice", "itemType": "RICE_PAKKI", "unit": "kg", "quantityChange": 5025, "weightPerUnit": null }, // 200*37.5 * 0.67 = 5025kg
    { "itemName": "Rice Bran", "itemType": "RICE_BRAN", "unit": "kg", "quantityChange": 750, "weightPerUnit": null }, // 200*37.5 * 0.33 * 0.10 = 247.5kg
    { "itemName": "Nakku / Kinki", "itemType": "NAKKU_KINKI", "unit": "kg", "quantityChange": 375, "weightPerUnit": null }, // 200*37.5 * 0.33 * 0.05 = 123.75kg
    { "itemName": "Broken", "itemType": "BROKEN", "unit": "kg", "quantityChange": 375, "weightPerUnit": null }, // 200*37.5 * 0.33 * 0.05 = 123.75kg
    { "itemName": "Husk", "itemType": "HUSK", "unit": "kg", "quantityChange": 975, "weightPerUnit": null } // 200*37.5 * 0.33 * 0.13 = 321.75kg
  ]
}
`;