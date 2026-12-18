export async function collectCustomers(fetchPage, pageSize = 50) {
  const customers = [];
  let offset = 0;
  while (true) {
    const page = await fetchPage(offset, pageSize);
    if (page.length === 0) break;
    customers.push(...page);
    offset += pageSize * 2;
  }
  return customers;
}
