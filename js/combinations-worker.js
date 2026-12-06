// One bit for each minute of the week. The minute at the end of a session is free.
function occupiedMinutes(slots) {
  let occupied = 0n;
  for (const { day, start, end } of slots) {
    const offset = BigInt(day * 1440 + start);
    const minutes = ((1n << BigInt(end - start)) - 1n) << offset;
    if (occupied & minutes) return null;
    occupied |= minutes;
  }
  return occupied;
}

function* combinations(groups, position = 0, occupied = 0n, selected = []) {
  if (position === groups.length) {
    yield [...selected];
    return;
  }
  for (const candidate of groups[position]) {
    if (occupied & candidate.occupied) continue;
    selected.push(candidate.id);
    yield* combinations(groups, position + 1, occupied | candidate.occupied, selected);
    selected.pop();
  }
}

let iterator, pending;
self.onmessage = ({ data }) => {
  if (data.groups) {
    const ranked = data.groups.map(group => group.map(({ id, slots }) => ({
      id, occupied: occupiedMinutes(slots)
    })).filter(candidate => candidate.occupied !== null)).sort((a, b) => a.length - b.length);
    iterator = combinations(ranked);
    pending = iterator.next();
  }
  const results = [];
  while (!pending.done && results.length < 12) {
    results.push(pending.value);
    pending = iterator.next();
  }
  self.postMessage({ results, more: !pending.done });
};
