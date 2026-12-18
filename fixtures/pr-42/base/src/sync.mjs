import { collectCustomers } from "./batch.mjs";

export async function runNightlySync(fetchPage) {
  const customers = await collectCustomers(fetchPage);
  console.log(`Nightly sync finished, collected ${customers.length} customers.`);
  return { customers };
}
