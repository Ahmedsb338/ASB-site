/** Branch search matches Branch Name (either language) or Store ID, case-insensitively. An empty query matches everything. */
export const matchesBranch = (s: { store_code: string; name: string; name_ar: string | null }, q: string): boolean => {
  const n = q.trim().toLowerCase();
  return n === '' || `${s.store_code} ${s.name} ${s.name_ar ?? ''}`.toLowerCase().includes(n);
};
