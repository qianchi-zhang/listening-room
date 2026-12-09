export function validReport(value) {
  return (
    !!value &&
    typeof value.generatedAt === "string" &&
    Array.isArray(value.reports) &&
    value.reports.length > 0 &&
    Array.isArray(value.calendar) &&
    value.reports.every(
      (r) =>
        typeof r.id === "string" &&
        ["week", "month", "year"].includes(r.type) &&
        Array.isArray(r.daily),
    )
  );
}
export function selectedReportId(previous, next, type, currentId) {
  const oldLatest = previous?.reports.find((r) => r.type === type)?.id;
  const newLatest = next.reports.find((r) => r.type === type)?.id;
  return !currentId || currentId === oldLatest
    ? newLatest
    : next.reports.some((r) => r.id === currentId)
      ? currentId
      : newLatest;
}
export function createPoller({
  load,
  onData,
  onState,
  isVisible = () => !document.hidden,
  interval = 30 * 60 * 1000,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
}) {
  let timer = null,
    running = false,
    stopped = false;
  async function refresh() {
    if (stopped || running) return;
    if (timer !== null) clearTimer(timer);
    timer = null;
    if (!isVisible()) return;
    running = true;
    try {
      const data = await load();
      if (!validReport(data)) throw Error("Invalid report");
      await onData(data);
      onState("live");
    } catch {
      onState("offline");
    } finally {
      running = false;
      if (!stopped && isVisible()) timer = setTimer(refresh, interval);
    }
  }
  return {
    refresh,
    stop() {
      stopped = true;
      if (timer !== null) clearTimer(timer);
    },
  };
}
