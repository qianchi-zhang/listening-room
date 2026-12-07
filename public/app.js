const $ = (s) => document.querySelector(s);
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
let data,
  type = "week",
  current,
  visible = [];
const short = (s) => s.slice(5).replace("-", ".");
const safeUrl = (url) => {
  try {
    const u = new URL(url);
    return u.protocol === "https:" ? u.href : "";
  } catch {
    return "";
  }
};
function musicLink(item, kind) {
  const a = encodeURIComponent(kind === "artists" ? item.name : item.artist);
  return `https://www.last.fm/music/${a}${kind === "artists" ? "" : kind === "tracks" ? "/_/" + encodeURIComponent(item.name) : "/" + encodeURIComponent(item.name)}`;
}
function art(item) {
  return safeUrl(data.artwork[item.appleId]?.url);
}
function artwork(item) {
  const src = art(item);
  return src
    ? `<img src="${esc(src)}" alt="${esc(item.name)} 的专辑封面" loading="lazy" referrerpolicy="no-referrer">`
    : '<div class="placeholder" aria-label="暂无封面">♫</div>';
}
function renderBars() {
  const r = current;
  const previous = $("#compare").checked ? r.comparison : null;
  const monthly = (days) => {
    const map = new Map();
    for (const d of days) {
      const key = d.date.slice(0, 7);
      map.set(key, (map.get(key) || 0) + d.count);
    }
    return [...map].map(([date, count]) => ({ date, count }));
  };
  const chartDays = r.type === "year" ? monthly(r.daily) : r.daily;
  const previousDays = previous
    ? r.type === "year"
      ? monthly(previous.daily)
      : previous.daily
    : [];
  const max = Math.max(
    1,
    ...chartDays.map((x) => x.count),
    ...previousDays.map((x) => x.count),
  );
  $("#daily").className = "daily " + r.type;
  $("#daily").innerHTML = chartDays
    .map(
      (d, i) =>
        `<div class="day" title="${d.date}：${d.count} 次${previous ? "；上一期对应日 " + (previousDays[i]?.count ?? 0) + " 次" : ""}"><div class="bars">${previous ? `<div class="bar prev" style="height:${((previousDays[i]?.count || 0) / max) * 100}%"></div>` : ""}<div class="bar" style="height:${(d.count / max) * 100}%"><b>${d.count}</b></div></div><span>${r.type === "week" ? ["日", "一", "二", "三", "四", "五", "六"][new Date(d.date + "T12:00:00+08:00").getUTCDay()] : r.type === "year" ? Number(d.date.slice(-2)) + "月" : Number(d.date.slice(-2))}</span></div>`,
    )
    .join("");
  $("#legend-prev").hidden = !previous;
}
function rank(kind, label) {
  const items = current[kind],
    first = items[0];
  if (!first)
    return `<article class="rank ${kind}"><div class="rank-heading"><h2>${label}</h2><strong>0</strong></div><p>这一期还没有记录。</p></article>`;
  return `<article class="rank ${kind}"><div class="rank-heading"><h2>${label}</h2><strong>${current.counts[kind]}</strong></div><a class="feature" href="${musicLink(first, kind)}" target="_blank" rel="noreferrer">${kind === "artists" ? `<div class="artist-symbol" aria-hidden="true">${esc(first.name.slice(0, 2))}</div>` : artwork(first)}<div class="feature-copy"><p>最常听的${label} / #1</p><h3>${esc(first.name)}</h3><span>${first.artist ? esc(first.artist) + " · " : ""}${first.count} 次记录</span></div></a><ol>${items
    .slice(1)
    .map(
      (item, i) =>
        `<li ${i >= 4 ? "hidden" : ""}><a href="${musicLink(item, kind)}" target="_blank" rel="noreferrer"><span class="num">${String(i + 2).padStart(2, "0")}</span><span class="name">${esc(item.name)}${item.artist ? `<small>${esc(item.artist)}</small>` : ""}</span><span class="count">${item.count}</span></a></li>`,
    )
    .join(
      "",
    )}</ol>${items.length > 5 ? '<button class="more" aria-expanded="false">展开前 ' + items.length + " 名 ＋</button>" : ""}</article>`;
}
function render() {
  const r = current;
  $("#range").textContent =
    `${r.start.replaceAll("-", ".")} — ${r.end.replaceAll("-", ".")}`;
  $("#partial").textContent = r.partialCoverage
    ? "部分年份 · 历史未完整覆盖"
    : r.complete
      ? "完整周期"
      : "本期进行中";
  $("#total").textContent = r.total.toLocaleString();
  const prev = r.comparison?.total;
  $("#delta").textContent = prev
    ? `${r.total >= prev ? "↑" : "↓"} ${Math.round((Math.abs(r.total - prev) / prev) * 100)}% 对比上一期`
    : r.complete
      ? "这一期，你听过的声音"
      : "音乐还在继续，本期持续积累";
  $("#hero-note").textContent =
    `${r.counts.artists} 位艺人，${r.counts.albums} 张专辑，${r.counts.tracks} 首歌。`;
  $("#compare").disabled = !r.comparison;
  renderBars();
  $("#rankings").innerHTML =
    rank("artists", "艺人") + rank("albums", "专辑") + rank("tracks", "单曲");
  const max = Math.max(1, ...r.hours);
  $("#hours").innerHTML = r.hours
    .map(
      (count, h) =>
        `<div class="hour" style="height:${(count / max) * 100}%" title="${h}:00–${h}:59 · ${count} 次"></div>`,
    )
    .join("");
  const peak = r.hours.indexOf(Math.max(...r.hours));
  $("#peak").textContent = r.total
    ? `${String(peak).padStart(2, "0")}:00 — ${String(peak + 1).padStart(2, "0")}:00`
    : "暂无记录";
  $("#average").textContent = `${(r.total / r.daily.length).toFixed(1)} 次`;
  const day = [...r.daily].sort((a, b) => b.count - a.count)[0];
  $("#busiest").textContent = day?.count
    ? `${short(day.date)} · ${day.count} 次`
    : "暂无记录";
  $("#active").textContent =
    `${r.daily.filter((d) => d.count).length} / ${r.daily.length} 天`;
  $("#favorite").textContent = r.artists[0]?.name || "暂无记录";
  $("#shelf").innerHTML = r.albums
    .slice(0, 5)
    .map(
      (item) =>
        `<a class="sleeve" href="${safeUrl(data.artwork[item.appleId]?.link) || musicLink(item, "albums")}" target="_blank" rel="noreferrer">${artwork(item)}<h3>${esc(item.name)}</h3><p>${esc(item.artist)}<br>${item.count} 次记录</p></a>`,
    )
    .join("");
  const index = visible.indexOf(r);
  $("#prev").disabled = index >= visible.length - 1;
  $("#next").disabled = index === 0;
  $("#period").value = r.id;
  document.title = `Qian03 · ${short(r.start)} 的音乐${type === "week" ? "一周" : type === "month" ? "一月" : "一年"}`;
  $("#report").hidden = false;
  history.replaceState(null, "", "#" + r.id);
  document.querySelectorAll("img").forEach((img) =>
    img.addEventListener(
      "error",
      () => {
        const div = document.createElement("div");
        div.className = "placeholder";
        div.textContent = "♫";
        div.setAttribute("aria-label", "封面暂不可用");
        img.replaceWith(div);
      },
      { once: true },
    ),
  );
}
function setType(next, id) {
  type = next;
  visible = data.reports.filter((r) => r.type === type);
  document
    .querySelectorAll("[data-type]")
    .forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.type === type)),
    );
  $("#period").innerHTML = visible
    .map(
      (r) =>
        `<option value="${r.id}">${r.type === "year" ? r.year + " 年" : short(r.start) + " — " + short(r.end)}${r.partialCoverage ? " · 部分" : r.complete ? "" : " · 进行中"}</option>`,
    )
    .join("");
  current =
    visible.find((r) => r.id === id) ||
    visible.find((r) => r.complete) ||
    visible[0];
  if (!current) {
    $("#report").hidden = true;
    $("#status").textContent = "还没有足够记录生成这一类报告。";
    return;
  }
  $("#status").textContent = "";
  render();
}
$("#compare").addEventListener("change", renderBars);
$("#period").addEventListener("change", (e) => {
  current = visible.find((r) => r.id === e.target.value);
  render();
});
$("#prev").addEventListener("click", () => {
  current = visible[visible.indexOf(current) + 1];
  render();
});
$("#next").addEventListener("click", () => {
  current = visible[visible.indexOf(current) - 1];
  render();
});
document
  .querySelectorAll("[data-type]")
  .forEach((b) => b.addEventListener("click", () => setType(b.dataset.type)));
$("#rankings").addEventListener("click", (e) => {
  const button = e.target.closest(".more");
  if (!button) return;
  const expanded = button.getAttribute("aria-expanded") === "true";
  button
    .closest(".rank")
    .querySelectorAll("li")
    .forEach((li, i) => (li.hidden = i >= 4 && expanded));
  button.setAttribute("aria-expanded", String(!expanded));
  button.textContent = expanded ? "展开更多 ＋" : "收起 −";
});
try {
  const response = await fetch("./data/report.json");
  if (!response.ok) throw Error();
  data = await response.json();
  const format = (s) =>
    new Date(s).toLocaleString("zh-CN", {
      timeZone: "Asia/Taipei",
      hour12: false,
    });
  $("#coverage").textContent =
    `独立档案已保存 ${data.retained.toLocaleString()} 条记录，覆盖 ${format(data.earliest)} 至 ${format(data.latest)}。档案按月持续追加；初始数据来自 1,000 条滚动账本，开始归档前丢失的历史尚未补齐。`;
  $("#updated").textContent = "快照更新于 " + format(data.generatedAt);
  const id = location.hash.slice(1);
  setType(
    id.startsWith("year-")
      ? "year"
      : id.startsWith("month-")
        ? "month"
        : "week",
    id,
  );
} catch {
  $("#status").textContent =
    "报告暂时加载失败，请刷新重试。若持续失败，请检查 data/report.json 是否已部署。";
}
