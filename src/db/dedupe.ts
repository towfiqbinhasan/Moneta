import { db } from './db';
import type { Base, Category } from './types';

let inFlight: Promise<number> | null = null;

/**
 * Merge duplicate categories (same kind, parent, and case-insensitive trimmed name).
 * Remaps subcategories, transactions, recurring rules, templates, bills, and budgets
 * to the single surviving category, then deletes duplicates with tombstones for sync.
 * Returns the number of duplicate categories removed.
 */
export function dedupeCategories(): Promise<number> {
  if (inFlight) return inFlight;
  inFlight = runDedupeCategories().finally(() => { inFlight = null; });
  return inFlight;
}

async function runDedupeCategories(): Promise<number> {
  const refTables = ['transactions', 'recurring', 'templates', 'bills', 'budgets'] as const;
  return db.transaction('rw', [db.categories, db.tombstones, ...refTables.map((t) => db.table(t))], async () => {
    const all = await db.categories.toArray();
    if (all.length < 2) return 0;

    // Deterministic order so every device picks the exact same surviving category.
    const sorted = [...all].sort((a, b) => (a.order - b.order) || (a.createdAt - b.createdAt) || a.id.localeCompare(b.id));
    const remap = new Map<string, string>();

    // 1. Top-level categories
    const topKeeper = new Map<string, Category>();
    for (const c of sorted) {
      if (c.parentId) continue;
      const key = `${c.kind}:${c.name.trim().toLowerCase()}`;
      const keep = topKeeper.get(key);
      if (!keep) topKeeper.set(key, c);
      else remap.set(c.id, keep.id);
    }

    // 2. Subcategories (resolved under their surviving parent)
    const subKeeper = new Map<string, Category>();
    const reparent: Category[] = [];
    for (const c of sorted) {
      if (!c.parentId) continue;
      const parentId = remap.get(c.parentId) ?? c.parentId;
      const key = `${c.kind}:${parentId}:${c.name.trim().toLowerCase()}`;
      const keep = subKeeper.get(key);
      if (!keep) {
        subKeeper.set(key, c);
        if (c.parentId !== parentId) reparent.push({ ...c, parentId });
      } else {
        remap.set(c.id, keep.id);
      }
    }

    if (!remap.size && !reparent.length) return 0;

    const now = Date.now();

    for (const table of refTables) {
      const rows = (await db.table(table).toArray()) as (Base & { categoryId?: string; categoryIds?: string[] })[];
      const changed: Base[] = [];
      for (const rec of rows) {
        if (table === 'budgets') {
          if (rec.categoryIds?.some((id) => remap.has(id))) {
            const mapped = [...new Set(rec.categoryIds.map((id) => remap.get(id) ?? id))];
            changed.push({ ...rec, categoryIds: mapped, updatedAt: now } as Base);
          }
        } else if (rec.categoryId && remap.has(rec.categoryId)) {
          changed.push({ ...rec, categoryId: remap.get(rec.categoryId), updatedAt: now } as Base);
        }
      }
      if (changed.length) await db.table(table).bulkPut(changed);
    }

    if (reparent.length) {
      await db.categories.bulkPut(reparent.map((c) => ({ ...c, updatedAt: now })));
    }

    const dupIds = [...remap.keys()];
    if (dupIds.length) {
      await db.categories.bulkDelete(dupIds);
      await db.tombstones.bulkPut(dupIds.map((id) => ({ key: `categories:${id}`, table: 'categories', recordId: id, deletedAt: now })));
    }

    return dupIds.length;
  });
}
