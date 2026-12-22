// The order a command gives the names a folder listing returns (the DesignFiles and ProjectFiles listings have none): compared in upper
// case first, then by code unit, which is the order a Windows folder gives. A fixed order makes the lines a command says and the files
// it writes come out the same everywhere.

/** Compares two listing entries by name (`{ name }`). */
export function byName(a, b) {
  const [x, y] = [a.name.toUpperCase(), b.name.toUpperCase()];
  if (x === y) return a.name < b.name ? -1 : Number(a.name > b.name);
  return x < y ? -1 : 1;
}

/** Compares two paths (strings) segment by segment with the order of `byName`: a folder's files come together, in the order a depth-first listing gives. */
export function byPath(a, b) {
  const [x, y] = [a.split('/'), b.split('/')];
  for (let index = 0; index < Math.min(x.length, y.length); index += 1) {
    const order = byName({ name: x[index] }, { name: y[index] });
    if (order !== 0) return order;
  }
  return x.length - y.length;
}
