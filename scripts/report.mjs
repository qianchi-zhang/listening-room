export const DAY = 86400000,
  OFFSET = 8 * 3600000;
export const dateKey = (t) => new Date(t + OFFSET).toISOString().slice(0, 10);
export const midnight = (s) => Date.parse(s + "T00:00:00+08:00");
export function aggregate(rows, start, end, metadata = {}) {
  const valid = rows.filter((r) => {
    const t = Date.parse(r.timestamp_iso);
    return t >= start && t < end;
  });
  const before = rows.filter((r) => Date.parse(r.timestamp_iso) < start);
  const seen = Object.fromEntries(
    ["artists", "albums", "tracks"].map((k) => [
      k,
      new Set(
        before.map((r) =>
          JSON.stringify(
            k === "artists"
              ? [r.artist, ""]
              : [k === "albums" ? r.album : r.track, r.artist],
          ),
        ),
      ),
    ]),
  );
  const genres = new Map(),
    decades = new Map(),
    decadeAlbums = new Map();
  let metadataCount = 0,
    durationMs = 0,
    durationCount = 0;
  const dailySets = new Map();
  const maps = { artists: new Map(), albums: new Map(), tracks: new Map() };
  const daily = [],
    hours = Array(24).fill(0);
  for (let t = start; t < end; t += DAY)
    daily.push({ date: dateKey(t), count: 0 });
  const days = new Map(daily.map((d) => [d.date, d]));
  for (const r of valid) {
    const t = Date.parse(r.timestamp_iso);
    days.get(dateKey(t)).count++;
    const daySets = dailySets.get(dateKey(t)) || {
      artists: new Set(),
      albums: new Set(),
      tracks: new Set(),
    };
    dailySets.set(dateKey(t), daySets);
    const meta = metadata[r.catalog_id || r.track_id];
    if (meta?.genre) {
      metadataCount++;
      genres.set(meta.genre, (genres.get(meta.genre) || 0) + 1);
    }
    if (meta?.releaseDate) {
      const year = Number(meta.releaseDate.slice(0, 4));
      if (year > 0) {
        const decade = year < 1960 ? 1950 : Math.floor(year / 10) * 10;
        decades.set(decade, (decades.get(decade) || 0) + 1);
        if (r.album) {
          const albums = decadeAlbums.get(decade) || new Map();
          const key = JSON.stringify([r.album, r.artist]);
          const item = albums.get(key) || {
            name: r.album,
            artist: r.artist,
            count: 0,
            appleId: r.catalog_id || r.track_id || null,
          };
          item.count++;
          if (!metadata[item.appleId]?.url && meta.url)
            item.appleId = r.catalog_id || r.track_id;
          albums.set(key, item);
          decadeAlbums.set(decade, albums);
        }
      }
    }
    if (meta?.durationMs > 0) {
      durationMs += meta.durationMs;
      durationCount++;
    }
    hours[new Date(t + OFFSET).getUTCHours()]++;
    for (const [type, name, artist] of [
      ["artists", r.artist, ""],
      ["albums", r.album, r.artist],
      ["tracks", r.track, r.artist],
    ]) {
      if (!name) continue;
      const key = JSON.stringify([name, artist]);
      daySets[type].add(key);
      const item = maps[type].get(key) || {
        name,
        artist,
        count: 0,
        isNew: !seen[type].has(key),
        appleId: r.catalog_id || r.track_id || null,
      };
      item.count++;
      if (!metadata[item.appleId]?.url && meta?.url)
        item.appleId = r.catalog_id || r.track_id;
      maps[type].set(key, item);
    }
  }
  const ranks = Object.fromEntries(
    Object.entries(maps).map(([key, map]) => [
      key,
      [...map.values()].sort(
        (a, b) => b.count - a.count || a.name.localeCompare(b.name),
      ),
    ]),
  );
  return {
    total: valid.length,
    daily: daily.map((d) => ({
      ...d,
      counts: Object.fromEntries(
        Object.entries(
          dailySets.get(d.date) || { artists: [], albums: [], tracks: [] },
        ).map(([k, v]) => [k, v.size || 0]),
      ),
    })),
    discovery: Object.fromEntries(
      Object.entries(ranks).map(([k, v]) => [
        k,
        {
          count: v.filter((i) => i.isNew).length,
          top: v.find((i) => i.isNew) || null,
        },
      ]),
    ),
    genres: [...genres]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count),
    decades: [...decades]
      .map(([decade, count]) => ({
        decade,
        count,
        topAlbum:
          [...(decadeAlbums.get(decade)?.values() || [])].sort(
            (a, b) => b.count - a.count || a.name.localeCompare(b.name),
          )[0] || null,
      }))
      .sort((a, b) => a.decade - b.decade),
    metadataCount,
    durationMs,
    durationCount,
    hours,
    counts: Object.fromEntries(
      Object.entries(maps).map(([k, v]) => [k, v.size]),
    ),
    ...Object.fromEntries(
      Object.entries(ranks).map(([k, v]) => [k, v.slice(0, 20)]),
    ),
  };
}
export function buildReports(rows, now = Date.now(), metadata = {}) {
  const sorted = rows
    .filter((r) => Number.isFinite(Date.parse(r.timestamp_iso)))
    .sort((a, b) => Date.parse(a.timestamp_iso) - Date.parse(b.timestamp_iso));
  if (!sorted.length) throw Error("No timestamped records");
  // A full rolling buffer may truncate the earliest day: only label subsequent days complete.
  const coverageStart =
    midnight(dateKey(Date.parse(sorted[0].timestamp_iso))) + DAY;
  const today = midnight(dateKey(now));
  const weekday = new Date(today + OFFSET).getUTCDay();
  const friday = today - ((weekday + 2) % 7) * DAY;
  const ranges = [];
  for (let start = friday; start >= coverageStart; start -= 7 * DAY)
    ranges.push({
      type: "week",
      start,
      end: Math.min(start + 7 * DAY, today + DAY),
      complete: start + 7 * DAY <= today,
    });
  const current = new Date(today + OFFSET);
  for (let n = 0; ; n++) {
    const y = current.getUTCFullYear(),
      m = current.getUTCMonth() - n;
    const start = Date.UTC(y, m, 1) - OFFSET,
      end = Date.UTC(y, m + 1, 1) - OFFSET;
    if (start < coverageStart) break;
    ranges.push({
      type: "month",
      start,
      end: Math.min(end, today + DAY),
      complete: end <= today,
    });
  }
  const firstDay = midnight(dateKey(Date.parse(sorted[0].timestamp_iso)));
  for (
    let year = current.getUTCFullYear();
    year >= new Date(firstDay + OFFSET).getUTCFullYear();
    year--
  ) {
    const yearStart = Date.UTC(year, 0, 1) - OFFSET,
      yearEnd = Date.UTC(year + 1, 0, 1) - OFFSET;
    const partialCoverage = yearStart < coverageStart;
    ranges.push({
      type: "year",
      year,
      start: Math.max(yearStart, firstDay),
      end: Math.min(yearEnd, today + DAY),
      complete: !partialCoverage && yearEnd <= today,
      partialCoverage,
    });
  }
  return ranges.map((range) => {
    const previousStart =
      range.type === "week"
        ? range.start - 7 * DAY
        : range.type === "year"
          ? Date.UTC(range.year - 1, 0, 1) - OFFSET
          : Date.UTC(
              new Date(range.start + OFFSET).getUTCFullYear(),
              new Date(range.start + OFFSET).getUTCMonth() - 1,
              1,
            ) - OFFSET;
    const comparison =
      range.complete && previousStart >= coverageStart
        ? aggregate(sorted, previousStart, range.start, metadata)
        : null;
    return {
      ...range,
      id:
        range.type +
        "-" +
        (range.type === "year" ? range.year : dateKey(range.start)),
      start: dateKey(range.start),
      end: dateKey(range.end - DAY),
      ...aggregate(sorted, range.start, Math.min(range.end, now + 1), metadata),
      comparison,
    };
  });
}
