// SPDX licence expression check (S-FUN-25), no dependencies. Used by check-licenses.mjs and
// third-party-notices.mjs; tested by spdx.test.mjs.
// Grammar (SPDX annex D): or := and ("OR" and)* ; and := atom ("AND" atom)* ; atom := "(" or ")" | id ["WITH" id].
// AND binds tighter than OR. Malformed expressions fail (closed).

/** Parse to a tree: {or: [..]} | {and: [..]} | {id: "X" or "X WITH Y"}. Throws on malformed input. */
export function spdxParse(expr) {
  const toks = String(expr).match(/\(|\)|[^\s()]+/g) ?? [];
  let i = 0;
  const peek = () => toks[i];
  const isOp = (t, op) => typeof t === "string" && t.toUpperCase() === op;
  function or() {
    const parts = [and()];
    while (isOp(peek(), "OR")) { i++; parts.push(and()); }
    return parts.length === 1 ? parts[0] : { or: parts };
  }
  function and() {
    const parts = [atom()];
    while (isOp(peek(), "AND")) { i++; parts.push(atom()); }
    return parts.length === 1 ? parts[0] : { and: parts };
  }
  function atom() {
    const t = toks[i++];
    if (t === undefined || t === ")" || isOp(t, "AND") || isOp(t, "OR") || isOp(t, "WITH")) throw new Error("bad expression");
    if (t === "(") {
      const v = or();
      if (toks[i++] !== ")") throw new Error("missing )");
      return v;
    }
    if (isOp(peek(), "WITH")) {
      i++;
      const ex = toks[i++];
      if (ex === undefined || ex === "(" || ex === ")") throw new Error("bad WITH");
      return { id: `${t} WITH ${ex}` };
    }
    return { id: t };
  }
  const tree = or();
  if (i !== toks.length) throw new Error("trailing tokens");
  return tree;
}

/** true if `expr` is satisfiable with licences in `allow` (a Set of ids, incl. "X WITH Y" forms). */
export function spdxAllowed(expr, allow) {
  return spdxChoose(expr, allow) !== null;
}

/**
 * The licences we use a package under: for OR the allowed alternative with the lowest total rank
 * (`rank(id)`, default: order of `allow`; ties → first written), for AND all parts.
 * Returns a sorted array of ids, or null if not satisfiable / malformed.
 */
export function spdxChoose(expr, allow, rank) {
  const order = [...allow];
  const r = rank ?? ((id) => order.indexOf(id));
  function pick(n) {
    if (n.id) return allow.has(n.id) ? { ids: [n.id], cost: r(n.id) } : null;
    const subs = (n.or ?? n.and).map(pick);
    if (n.and) {
      if (subs.some((s) => !s)) return null;
      return { ids: subs.flatMap((s) => s.ids), cost: subs.reduce((a, s) => a + s.cost, 0) };
    }
    let best = null;
    for (const s of subs) if (s && (!best || s.cost < best.cost)) best = s;
    return best;
  }
  try {
    const p = pick(spdxParse(expr));
    return p ? [...new Set(p.ids)].sort() : null;
  } catch {
    return null;
  }
}
