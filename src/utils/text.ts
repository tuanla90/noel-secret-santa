export function stripVietnamese(input: string): string {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('en-US');
}

export function matchesSearchQuery(query: string, ...fields: (string | undefined)[]): boolean {
  const clean = stripVietnamese(query);
  if (!clean) return true;
  return fields.some((field) => stripVietnamese(field || '').includes(clean));
}
