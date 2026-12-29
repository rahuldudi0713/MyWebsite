import db from "../db.js";

/** Recalculates a product's rating and review count from APPROVED customer reviews */
export function refreshProductRating(productId) {
  const a = db.prepare("SELECT COUNT(*) n, AVG(rating) avg FROM reviews WHERE product_id = ? AND status = 'approved'").get(productId);
  db.prepare("UPDATE products SET rating = ?, reviews = ? WHERE id = ?").run(a.n ? Math.round(a.avg * 10) / 10 : 0, a.n, productId);
}

export function reviewSummary(productId) {
  const rows = db.prepare("SELECT rating, COUNT(*) n FROM reviews WHERE product_id = ? AND status = 'approved' GROUP BY rating").all(productId);
  const dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let total = 0, sum = 0;
  for (const r of rows) { dist[r.rating] = r.n; total += r.n; sum += r.rating * r.n; }
  return { average: total ? Math.round((sum / total) * 10) / 10 : 0, total, distribution: dist };
}
