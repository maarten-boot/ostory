// SPDX licence expression check (S-FUN-25), no dependencies. Used by check-licenses.mjs; tested by spdx.test.mjs.
// Grammar (SPDX annex D): or := and ("OR" and)* ; and := atom ("AND" atom)* ; atom := "(" or ")" | id ["WITH" id].
// AND binds tighter than OR. Malformed expressions fail (closed).

/** true if `expr` is satisfiable with licences in `allow` (a Set of ids, incl. "X WITH Y" forms). */
export function spdxAllowed(expr, allow) {
  const toks = String(expr).match(/\(|\)|[^\s()]+/g) ?? [];
  let i = 0;
  const peek = () => toks[i];
  const isOp = (t, op) => typeof t === "string" && t.toUpperCase() === op;
  function or() {
    let v = and();
    while (isOp(peek(), "OR")) { i++; const r = and(); v = v || r; }
    return v;
  }
  function and() {
    let v = atom();
    while (isOp(peek(), "AND")) { i++; const r = atom(); v = v && r; }
    return v;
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
      return allow.has(`${t} WITH ${ex}`);
    }
    return allow.has(t);
  }
  try {
    const v = or();
    return i === toks.length && v;
  } catch {
    return false;
  }
}
