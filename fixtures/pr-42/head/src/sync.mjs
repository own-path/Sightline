import { collectCustomers } from "./batch.mjs";

export async function runNightlySync(fetchPage) {
  const customers = await collectCustomers(fetchPage);
  console.log(`Nightly sync complete, status=success, collected ${customers.length} customers.`);
  return { customers };
}
