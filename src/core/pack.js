// Binary models travel as deflated base64 text, which every web host serves as an ordinary file.
export async function unpack(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); const s = atob((await r.text()).trim()), n = s.length, u = new Uint8Array(n); for (let i = 0; i < n; i++) u[i] = s.charCodeAt(i);
  if (typeof DecompressionStream !== 'undefined') { try { return await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer(); } catch { /* fall through to our own */ } }
  return inflate(u).buffer;
}
// Small DEFLATE decoder (RFC 1951, zlib wrapper) for browsers without DecompressionStream
export function inflate(d) {
  let p = 2, bit = 0, nb = 0, o = new Uint8Array(d.length * 4), n = 0; const need = k => { if (n + k > o.length) { const q = new Uint8Array(Math.max(o.length * 2, n + k)); q.set(o); o = q; } }, get = k => { while (nb < k) { bit |= d[p++] << nb; nb += 8; } const v = bit & ((1 << k) - 1); bit >>>= k; nb -= k; return v; };
  const table = L => { const c = new Uint16Array(16), off = new Uint16Array(16), sym = new Uint16Array(L.length); for (const l of L) c[l]++; c[0] = 0; for (let i = 1; i < 16; i++) off[i] = off[i - 1] + c[i - 1]; L.forEach((l, i) => { if (l) sym[off[l]++] = i; }); return { c, sym }; }, dec = t => { let code = 0, first = 0, idx = 0; for (let l = 1; l < 16; l++) { code |= get(1); const c = t.c[l]; if (code - c < first) return t.sym[idx + code - first]; idx += c; first = (first + c) << 1; code <<= 1; } throw new Error('inflate'); };
  const LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258], LE = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0], DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577], DE = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13], CO = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
  for (let last = 0; !last;) {
    last = get(1); const ty = get(2); if (ty === 0) { bit = nb = 0; const l = d[p] | d[p + 1] << 8; p += 4; need(l); o.set(d.subarray(p, p + l), n); n += l; p += l; continue; }
    let lt, dt; if (ty === 1) { const L = []; for (let i = 0; i < 288; i++) L.push(i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8); lt = table(L); dt = table(new Array(30).fill(5)); }
    else { const hl = get(5) + 257, hd = get(5) + 1, hc = get(4) + 4, C = new Array(19).fill(0); for (let i = 0; i < hc; i++) C[CO[i]] = get(3); const ct = table(C), L = []; while (L.length < hl + hd) { const s = dec(ct); if (s < 16) L.push(s); else { const v = s === 16 ? L[L.length - 1] : 0; let r = s === 16 ? 3 + get(2) : s === 17 ? 3 + get(3) : 11 + get(7); while (r--) L.push(v); } } lt = table(L.slice(0, hl)); dt = table(L.slice(hl)); }
    for (;;) { const s = dec(lt); if (s === 256) break; if (s < 256) { need(1); o[n++] = s; } else { const l = LB[s - 257] + get(LE[s - 257]), q = dec(dt), D = DB[q] + get(DE[q]); need(l); for (let i = 0; i < l; i++, n++) o[n] = o[n - D]; } }
  }
  return o.slice(0, n);
}
