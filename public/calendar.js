// Calendar is independently calculated from the user's dated archive, never a paid endpoint.
export function calendarCells(
  year,
  days,
  coverageStart,
  coverageEnd,
  rangeStart,
  rangeEnd,
) {
  const map = new Map(days.map((d) => [d.date, d]));
  const maximum = Math.max(
    0,
    ...days
      .filter(
        (d) =>
          d.date.startsWith(`${year}-`) &&
          d.date >= coverageStart &&
          d.date <= coverageEnd,
      )
      .map((d) => d.count),
  );
  return Array.from({ length: 12 }, (_, m) =>
    Array.from({ length: 31 }, (_, d) => {
      const date = `${year}-${String(m + 1).padStart(2, "0")}-${String(d + 1).padStart(2, "0")}`;
      const valid = d < new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
      const known =
        valid && date >= coverageStart && date <= coverageEnd && map.has(date);
      const count = known ? map.get(date).count : null;
      return {
        date,
        valid,
        known,
        count,
        counts: known ? map.get(date).counts : null,
        selected: date >= rangeStart && date <= rangeEnd,
        level: !known
          ? "unknown"
          : count === 0
            ? "level-0"
            : count === maximum
              ? "level-max"
              : `level-${Math.min(5, Math.max(1, Math.ceil((count / Math.max(maximum, 1)) * 5)))}`,
      };
    }),
  );
}
