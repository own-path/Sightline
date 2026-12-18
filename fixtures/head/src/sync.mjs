import { collectCustomers } from './batch.mjs';

export async function syncCustomers(fetchPage, log) {
  const customers = await collectCustomers(fetchPage);
  log('Customer sync completed successfully');
  return customers;
}
