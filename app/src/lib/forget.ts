// Everything this site keeps in the browser lives under "tranche." keys: the last judge run, the
// issuer desk, the investor's own bids and auditor keys handed over in this tab. This wipes them.
export function savedKeys(store: Storage): string[] {
  const out: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k && k.startsWith("tranche.")) out.push(k);
  }
  return out;
}
export function forgetEverything(stores: Storage[] = [localStorage, sessionStorage]): number {
  let n = 0;
  for (const s of stores) for (const k of savedKeys(s)) { s.removeItem(k); n++; }
  return n;
}
