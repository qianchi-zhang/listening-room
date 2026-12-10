const historical = document.body.dataset.report === 'history';
import { createPoller, selectedReportId } from "./live.js?v=half-hour-v1";
import { refreshTooltips } from "./hover.js";
import { calendarCells } from "./calendar.js";
const $ = (s) => document.querySelector(s),
  esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
const colors = { artists: "#c490ff", albums: "#51ffc5", tracks: "#469df8" },
  labels = { artists: "艺术家", albums: "专辑", tracks: "单曲" };
const palette = [
  "#c490ff",
  "#61d4b6",
  "#469df8",
  "#5911ac",
  "#165159",
  "#223689",
  "#8a4bd2",
  "#398d84",
];
let selectedDecade;
let liveState = "loading",
  lastChecked = null,
  pendingLiveReport = null;
let data,
  portraits = {},
  current,
  type = "week",
  visible = [],
  compare = true,
  calendarYear;
const pct = (n, d) => (d ? Math.round((n / d) * 100) : 0);
const dateLabel = (s) =>
  `${s.slice(0, 4)}年 ${["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"][Number(s.slice(5, 7)) - 1]} ${Number(s.slice(8))}日`;
const delta = (n, p) =>
  p
    ? `${n >= p ? "↑" : "↓"} ${pct(Math.abs(n - p), p)}%`
    : p === 0 && n
      ? "新增"
      : "—";
const url = (s) => {
  try {
    const u = new URL(s);
    return u.protocol === "https:" ? esc(u.href) : "";
  } catch {
    return "";
  }
};
function musicLink(item, kind) {
  const a = encodeURIComponent(kind === "artists" ? item.name : item.artist);
  return `https://www.last.fm/zh/music/${a}${kind === "artists" ? "" : kind === "tracks" ? "/_/" + encodeURIComponent(item.name) : "/" + encodeURIComponent(item.name)}`;
}
function imageUrl(item, kind) {
  if (!item) return "";
  return kind === "artists"
    ? portraits[item.name]
      ? portraits[item.name].startsWith("https://")
        ? portraits[item.name]
        : `https://lastfm-img.freetls.fastly.net/i/u/ar0/${portraits[item.name]}.jpg`
      : ""
    : data.artwork?.[item.appleId]?.url || "";
}
function image(item, kind, loading = "lazy") {
  const src = url(imageUrl(item, kind));
  return src
    ? `<img src="${src}" alt="${esc(item.name)}${kind === "artists" ? " 的艺人照片" : " 的专辑封面"}" loading="${loading}" referrerpolicy="no-referrer">`
    : `<div class="placeholder">${kind === "artists" ? "♙" : "♫"}<span>${kind === "artists" ? "暂无艺人照片" : "暂无专辑封面"}</span></div>`;
}
function wireImages() {
  refreshTooltips();
  document.querySelectorAll("img").forEach((i) => {
    i.addEventListener(
      "error",
      () => {
        i.outerHTML =
          '<div class="placeholder"><span>图片暂不可用</span></div>';
      },
      { once: true },
    );
  });
}
function chartDays(r) {
  if (r.type !== "year" && r.type !== "all") return r.daily;
  const m = new Map();
  for (const d of r.daily) {
    const k = d.date.slice(0, 7);
    m.set(k, (m.get(k) || 0) + d.count);
  }
  return [...m].map(([date, count]) => ({ date, count }));
}
function renderBars() {
  const r = current,
    days = chartDays(r),
    prev =
      compare && r.comparison
        ? chartDays({ ...r.comparison, type: r.type })
        : [];
  const max = Math.max(
    1,
    ...days.map((d) => d.count),
    ...prev.map((d) => d.count),
  );
  $("#daily").className = "daily " + (historical ? "history-months" : r.type);
  const bar = (d, previous = false) =>
    `<div class="bar${previous ? " prev" : ""}" tabindex="0" title="${d.date}；${d.count} 次记录" style="height:${(d.count / max) * 100}%"></div>`;
  $("#daily").innerHTML = days
    .map(
      (d, i) =>
        `<div class="day"><div class="bars">${prev[i] ? bar(prev[i], true) : ""}${bar(d)}</div><span>${r.type === "week" ? ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(d.date + "T12:00:00Z").getUTCDay()] : r.type === "all" ? d.date.slice(2).replace("-", "/") : r.type === "year" ? Number(d.date.slice(-2)) + "月" : Number(d.date.slice(-2))}</span></div>`,
    )
    .join("");
  $("#legend-prev").hidden = !prev.length;
  refreshTooltips();
}
function rank(kind) {
  const r = current,
    items = r[kind],
    first = items[0],
    d = r.discovery?.[kind],
    spark = r.daily.map((x) => x.counts?.[kind] || 0),
    max = Math.max(1, ...spark);
  return `<article class="rank ${kind}"><div class="rank-heading"><h2>${labels[kind]}</h2><div class="rank-summary"><strong>${r.counts[kind]}</strong><small>${delta(r.counts[kind], r.comparison?.counts[kind])}</small><div class="sparkline" aria-label="每天不同${labels[kind]}数">${spark.map((n, i) => `<i style="height:${(n / max) * 100}%" title="${r.daily[i].date}：${n}"></i>`).join("")}</div></div></div>${
    first
      ? `<button class="feature" data-item="${kind}:0">${image(first, kind, "eager")}<div class="feature-copy"><span class="badge">最佳${labels[kind]}</span><h3>#1 ${esc(first.name)}</h3>${first.artist ? `<small>${esc(first.artist)}</small>` : ""}<span class="plays">${first.count} 次记录</span></div></button><ol>${items
          .slice(1, 5)
          .map(
            (i, n) =>
              `<li><button data-item="${kind}:${n + 1}"><span class="num">#${n + 2}</span><span class="name">${esc(i.name)}</span><span class="count">${i.count}</span></button></li>`,
          )
          .join("")}</ol>`
      : '<div class="empty">本期暂无记录</div>'
  }<div class="discovery-heading"><span>新${labels[kind]}</span><strong>${pct(d?.count || 0, r.counts[kind])}%</strong><small>现有归档内首次出现</small></div>${d?.top ? `<button class="discovery-item" data-new="${kind}">${image(d.top, kind)}<b>#1 ${esc(d.top.name)}</b><small>${d.top.count} 次记录</small></button>` : '<div class="discovery-item note">本期没有归档内新发现</div>'}</article>`;
}
function renderRatio() {
  const r = current,
    kinds = ["tracks", "albums", "artists"];
  $("#ratio").innerHTML =
    `<svg viewBox="0 0 260 260" role="img" aria-label="不同歌曲、专辑和艺术家数占总播放数的比例">${kinds
      .map((k, i) => {
        const radius = [106.78125, 80.75, 54.1875][i],
          width = [24.4375, 21.25, 25.5][i],
          color = [colors.tracks, "#61d4b6", colors.artists][i],
          c = 2 * Math.PI * radius;
        return `<circle cx="130" cy="130" r="${radius}" fill="none" stroke="#1a1b1e" stroke-width="${width}"/>${r.counts[k] ? `<circle cx="130" cy="130" r="${radius}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-dasharray="${c * Math.min(1, r.counts[k] / Math.max(1, r.total))} ${c}" transform="rotate(-90 130 130)"></circle>` : ""}<image href="./assets/icons/${["track", "album", "artist"][i]}.svg" x="124" y="${124 - radius}" width="12" height="12" aria-hidden="true" pointer-events="none"/>`;
      })
      .join(
        "",
      )}</svg><div class="ratio-values">${kinds.map((k) => `<p>${labels[k]}<strong>${r.counts[k]}</strong><small>${r.comparison ? "对比 " + r.comparison.counts[k] + "（上一期）" : "无完整上一期数据"}</small></p>`).join("")}</div>`;
}
function fingerprintValues(r) {
  return [
    pct(r.daily.filter((d) => d.count).length, r.daily.length),
    pct(r.discovery?.artists?.count || 0, r.counts.artists),
    pct(r.counts.tracks, r.total),
    pct(
      r.artists.slice(0, 5).reduce((s, i) => s + i.count, 0),
      r.total,
    ),
    pct(Math.max(0, r.total - r.counts.tracks), r.total),
  ];
}
function renderFingerprint() {
  const names = ["一致性", "发现率", "歌曲多样性", "集中度", "重放率"],
    v = fingerprintValues(current);
  const point = (i, n) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    return [220 + Math.cos(a) * n, 155 + Math.sin(a) * n];
  };
  $("#fingerprint").innerHTML =
    `<p class="fingerprint-legend">Qian03 · 归档统计</p><svg class="radar" viewBox="0 0 440 310" role="img" aria-label="${names.map((n, i) => n + v[i] + "%").join("，")}">${[30, 60, 90, 120].map((n) => `<polygon points="${names.map((_, i) => point(i, n).join(",")).join(" ")}" fill="none" stroke="#45464a" stroke-dasharray="2 4"/>`).join("")}${names.map((_, i) => `<path d="M220 155 L${point(i, 120).join(" ")}" stroke="#333"/>`).join("")}<polygon points="${v.map((n, i) => point(i, n * 1.2).join(",")).join(" ")}" fill="#c490ff35" stroke="#c490ff" stroke-width="2"/>${names
      .map((n, i) => {
        const [x, y] = point(i, 145);
        const [px, py] = point(i, v[i] * 1.2);
        const explanation = [
          "有播放的天数占比",
          "归档内首次出现的艺术家占比",
          "不同歌曲数占总播放次数",
          "前五位艺术家的播放次数占比",
          "重复歌曲的播放次数占比",
        ][i];
        return `<circle class="radar-point" cx="${px}" cy="${py}" r="4" fill="#c490ff"><title>${n} ${v[i]}%：${explanation}</title></circle><text x="${x}" y="${y}" font-size="12" text-anchor="middle"><title>${n} ${v[i]}%：${explanation}</title>${n}<tspan x="${x}" dy="17" fill="#c490ff">${v[i]}%</tspan></text>`;
      })
      .join(
        "",
      )}</svg><p class="note">按个人归档计算；没有全球平均值。点击 ? 查看口径。</p>`;
}
function renderTags() {
  const r = current,
    periods = historical ? data.genrePeriods : data.reports
      .filter((x) => x.type === r.type && x.start <= r.start)
      .slice(0, 6)
      .reverse(),
    totals = new Map();
  for (const p of periods)
    for (const g of p.genres || [])
      totals.set(g.name, (totals.get(g.name) || 0) + g.count);
  const names = [...totals]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name]) => name);
  if (!names.length) {
    $("#tags").innerHTML = '<div class="empty">尚无可匹配的歌曲分类</div>';
    return;
  }
  const columns = periods.map((p) =>
      names.map((n) => p.genres?.find((g) => g.name === n)?.count || 0),
    ),
    max = Math.max(1, ...columns.map((c) => c.reduce((a, b) => a + b, 0)));
  const bounds = columns.map((c) => {
    let y = (240 - (c.reduce((a, b) => a + b, 0) / max) * 200) / 2;
    return c.map((n) => {
      const top = y;
      y += (n / max) * 200;
      return [top, y];
    });
  });
  // A single available period still needs a visible, hoverable area.
  if (bounds.length === 1) bounds.push(bounds[0]);
  const x = (i) => 40 + (i * 1020) / Math.max(1, bounds.length - 1);
  const line = (pts) =>
    pts.map((p, i) => `${i ? "L" : "M"} ${p.join(" ")}`).join(" ");
  const bandLabels = names
    .map((name, j) => {
      const positions = bounds.map((b, i) => ({ i, size: b[j][1] - b[j][0] }));
      const best = positions.sort((a, b) => b.size - a.size)[0];
      if (best.size < 18) return "";
      const tx = Math.max(110, Math.min(990, x(best.i)));
      const ty = (bounds[best.i][j][0] + bounds[best.i][j][1]) / 2;
      return `<text class="tag-band-label" x="${tx}" y="${ty}" text-anchor="middle" dominant-baseline="middle">${esc(name)}</text>`;
    })
    .join("");
  $("#tags").innerHTML =
    `<svg class="tags-chart" viewBox="0 0 1100 280" preserveAspectRatio="none" role="img" aria-label="最近 ${periods.length} 期 Apple 分类趋势">${names
      .map((n, j) => {
        const top = bounds.map((b, i) => [x(i), b[j][0]]),
          bottom = bounds.map((b, i) => [x(i), b[j][1]]).reverse();
        return `<path d="${line([...top, ...bottom])} Z" fill="${palette[j]}" stroke="#0006"><title>${esc(n)}</title></path>`;
      })
      .join(
        "",
      )}${bandLabels}${periods.map((p, i) => `<text x="${periods.length === 1 ? 550 : x(i)}" y="265" font-size="12" text-anchor="middle">${historical ? p.start.slice(0,4) : p.end.slice(5)}</text>`).join("")}</svg><div class="tag-legend">${names.map((n, i) => `<span><i style="background:${palette[i]}"></i>${esc(n)}</span>`).join("")}</div><p class="note">Apple 曲目分类，非 Last.fm 社区标签。本期已匹配 ${r.metadataCount || 0}/${r.total} 条播放。</p>`;
}
function renderDecades() {
  const r = current,
    ds = r.decades || [],
    max = Math.max(1, ...ds.map((d) => d.count));
  if (!ds.some((d) => d.decade === selectedDecade))
    selectedDecade = [...ds].sort((a, b) => b.count - a.count)[0]?.decade;
  $("#decades").innerHTML = `<div class="decade-list">${[
    1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020,
  ]
    .map((d) => {
      const n = ds.find((x) => x.decade === d)?.count || 0;
      const label = d === 1950 ? "1960 年以前" : d + " 年代";
      return `<button class="decade" data-decade="${d}" aria-pressed="${selectedDecade === d}" aria-label="${label}：${n} 次播放" ${n ? "" : "disabled"}><span>${label}</span><span class="decade-track"><i style="width:${(n / max) * 83.33}%"></i></span></button>`;
    })
    .join(
      "",
    )}</div><div id="decade-best" aria-live="polite"></div><p class="note">按 Apple 发行日期；已匹配 ${ds.reduce((s, d) => s + d.count, 0)}/${r.total} 条。再版可能归入较新的年代。</p>`;
  renderDecadeBest();
}
function renderDecadeBest() {
  const decade = current.decades?.find((d) => d.decade === selectedDecade),
    item = decade?.topAlbum;
  $("#decade-best").innerHTML = item
    ? `<button class="decade-album">${image(item, "albums")}<span><small>最佳专辑 · ${selectedDecade === 1950 ? "1960 年以前" : selectedDecade + " 年代"}</small><strong>${esc(item.artist)} 的 ${esc(item.name)}</strong></span></button>`
    : '<p class="note">暂无可匹配的最佳专辑</p>';
  wireImages();
}
$("#decades").addEventListener("click", (e) => {
  const b = e.target.closest("[data-decade]");
  if (b) {
    selectedDecade = Number(b.dataset.decade);
    $("#decades")
      .querySelectorAll("[data-decade]")
      .forEach((el) => el.setAttribute("aria-pressed", String(el === b)));
    renderDecadeBest();
  }
  if (e.target.closest(".decade-album")) {
    showItem(
      "albums",
      current.decades.find((d) => d.decade === selectedDecade)?.topAlbum,
      `最佳专辑 · ${selectedDecade === 1950 ? "1960 年以前" : selectedDecade + " 年代"}`,
    );
  }
});
function renderClock() {
  const hours = current.hours,
    max = Math.max(1, ...hours),
    peak = hours.indexOf(Math.max(...hours));
  const p = (radius, angle) =>
    [130 + radius * Math.sin(angle), 130 - radius * Math.cos(angle)].join(" ");
  const wedge = (i, r) => {
    const a = (i * Math.PI) / 12 + 0.015,
      b = ((i + 1) * Math.PI) / 12 - 0.015;
    return `M ${p(46, a)} L ${p(r, a)} A ${r} ${r} 0 0 1 ${p(r, b)} L ${p(46, b)} A 46 46 0 0 0 ${p(46, a)} Z`;
  };
  $("#clock").innerHTML =
    `<svg viewBox="0 0 260 260" role="img" aria-label="24小时播放分布，最繁忙 ${peak}点 ${hours[peak]}次">${hours.map((n, i) => `<path d="${wedge(i, 120)}" fill="#22242a"/><path d="${wedge(i, 46 + (n / max) * 74)}" fill="#469df8"><title>${String(i).padStart(2, "0")}:00–${String(i).padStart(2, "0")}:59：${n} 次</title></path>`).join("")}<text x="130" y="100" text-anchor="middle" font-size="10">00</text><text x="163" y="134" text-anchor="middle" font-size="10">06</text><text x="130" y="165" text-anchor="middle" font-size="10">12</text><text x="96" y="134" text-anchor="middle" font-size="10">18</text></svg><div class="clock-facts"><p>最繁忙的时间</p><strong>${String(peak).padStart(2, "0")}:00</strong><p>在最繁忙时间内的音乐记录</p><strong>${hours[peak]}</strong><p>台北时间 UTC+8</p></div>`;
}
function renderFacts() {
  const r = current,
    busy = [...r.daily].sort((a, b) => b.count - a.count)[0];
  $("#facts").innerHTML =
    `<article class="fact"><p>收听时间</p><strong>${r.durationCount ? (r.durationMs / 3600000).toFixed(1) + " 小时" : "暂无时长"}</strong><small>完整曲目时长估算 · 匹配 ${r.durationCount || 0}/${r.total}</small></article><article class="fact"><p>平均音乐记录</p><strong>${(r.total / r.daily.length).toFixed(1)} <small>/天</small></strong><small>${r.comparison ? delta(r.total / r.daily.length, r.comparison.total / r.comparison.daily.length) + " vs. 上一期" : "尚无完整上一期"}</small></article><article class="fact"><p>音乐记录最活跃的一天</p><strong>${busy.count} <small>${dateLabel(busy.date)}</small></strong><small>${r.daily.filter((d) => d.count).length} 天有音乐陪伴</small></article>`;
}
function localDate(iso) {
  return new Date(Date.parse(iso) + 8 * 3600000).toISOString().slice(0, 10);
}
function renderCalendar() {
  const year = Number(calendarYear),
    start = localDate(data.earliest),
    end = localDate(data.generatedAt),
    cells = calendarCells(
      year,
      data.calendar || [],
      start,
      end,
      current.start,
      current.end,
    );
  $("#heatmap").innerHTML =
    `<div class="heatmap"><span></span>${Array.from({ length: 31 }, (_, i) => `<span class="day-label">${i + 1}</span>`).join("")}${cells.map((month, m) => `<span class="month-label">${m + 1}月</span>${month.map((c) => (!c.valid ? "<span></span>" : `<button class="heat-cell ${c.level} ${c.selected ? "" : "outside-period"}" data-date="${c.date}" aria-label="${c.date}：${c.known ? c.count + " 次播放" : "未覆盖"}${c.date === start ? "（首日不完整）" : ""}" title="${c.date} · ${c.known ? c.count + " 次播放" : "未覆盖"}" ${c.known ? "" : "disabled"}></button>`)).join("")}`).join("")}</div>`;
  $("#calendar-caption").textContent =
    historical ? `${year} 年 · 未收录日期为未覆盖 · ${current.uncertainDatePlays} 次日期不确定的播放仅计入总榜` : `${year} 年 · 本期日期高亮 · 白色为全年最高 · 首个归档日 ${start} 可能不完整`;
  $("#calendar-year").value = String(year);
  $("#day-detail").textContent = "点击日期，查看当天的播放次数。";
  refreshTooltips();
}
function showDay(date) {
  const d = data.calendar.find((x) => x.date === date);
  if (!d) return;
  document
    .querySelectorAll(".selected-day")
    .forEach((e) => e.classList.remove("selected-day"));
  document
    .querySelector(`[data-date="${date}"]`)
    ?.classList.add("selected-day");
  $("#day-detail").innerHTML =
    `<strong>${dateLabel(date)}</strong><b>${d.count} 次播放</b><span> · ${d.counts?.artists || 0} 位艺术家 · ${d.counts?.albums || 0} 张专辑 · ${d.counts?.tracks || 0} 首歌曲</span>${date === localDate(data.earliest) ? '<p class="note">开始归档的第一天，记录可能不完整。</p>' : ""}`;
}
function openDialog(content) {
  $("#dialog-content").innerHTML = content;
  $("#detail-dialog").showModal();
  wireImages();
}
function showItem(kind, item, badge = labels[kind]) {
  if (!item) return;
  openDialog(
    `<div class="dialog-image">${image(item, kind, "eager")}</div><div class="dialog-body" style="--accent:${colors[kind]}"><span class="badge">${esc(badge)}</span><h2 id="dialog-title">${esc(item.name)}</h2>${item.artist ? `<p>${esc(item.artist)}</p>` : ""}<p class="dialog-stat">${item.count}<small>次音乐记录</small></p><p class="note">${current.start} — ${current.end}</p><a href="${musicLink(item, kind)}" target="_blank" rel="noreferrer">查看${labels[kind]}页面 →</a><a href="https://www.last.fm/zh/user/Qian03/library/music/${encodeURIComponent(kind === "artists" ? item.name : item.artist)}" target="_blank" rel="noreferrer">查看 Qian03 音乐库中的艺术家 →</a>${kind !== "artists" && url(data.artwork?.[item.appleId]?.link) ? `<a href="${url(data.artwork[item.appleId].link)}" target="_blank" rel="noreferrer">在 Apple Music 打开 →</a>` : ""}</div>`,
  );
}
function showCompare() {
  const r = current,
    p = r.comparison;
  openDialog(
    `<div class="dialog-body"><h2 id="dialog-title">对比报告</h2><p class="note">Qian03 · 本期与上一完整周期</p>${p ? `<table class="compare-table"><thead><tr><th>统计</th><th>本期</th><th>上一期</th></tr></thead><tbody>${[["音乐记录", r.total, p.total], ...Object.keys(labels).map((k) => [labels[k], r.counts[k], p.counts[k]]), ["平均每日音乐记录", (r.total / r.daily.length).toFixed(1), (p.total / p.daily.length).toFixed(1)]].map((row) => `<tr>${row.map((v) => `<td>${v}</td>`).join("")}</tr>`).join("")}</tbody></table><label class="compare-toggle"><input id="compare-toggle" type="checkbox" ${compare ? "checked" : ""}> 在概览图中显示上一期</label>` : '<div class="empty">上一期没有完整档案，暂时无法对比。</div>'}</div>`,
  );
  $("#compare-toggle")?.addEventListener("change", (e) => {
    compare = e.target.checked;
    renderBars();
  });
}
function render() {
  selectedDecade = undefined;
  const r = current;
  $("#range").textContent = `${dateLabel(r.start)} - ${dateLabel(r.end)}`;
  $("#partial").textContent = r.partialCoverage
    ? "部分历史"
    : r.complete
      ? ""
      : "本期进行中";
  $("#total").textContent = r.total.toLocaleString();
  $("#delta").textContent = r.comparison
    ? `${delta(r.total, r.comparison.total)} vs. 上${{ week: "周", month: "月", year: "年" }[r.type]}`
    : "从每一次播放，记录你的音乐";
  updateLiveStatus();
  renderBars();
  $("#rankings").innerHTML = Object.keys(labels).map(rank).join("");
  renderRatio();
  renderFingerprint();
  renderTags();
  renderDecades();
  renderClock();
  renderFacts();
  calendarYear = String(r.year || (historical ? r.end : r.start).slice(0, 4));
  renderCalendar();
  $("#community-total").textContent = r.total;
  const first = r.tracks[0];
  $("#profile-track").innerHTML = first
    ? `${image(first, "tracks", "eager")}<p><small>本期最佳单曲</small><b>${esc(first.name)}</b><span>${esc(first.artist)}</span></p>`
    : "";
  $("#prev").disabled = visible.indexOf(r) >= visible.length - 1;
  $("#next").disabled = visible.indexOf(r) === 0;
  $("#period").value = r.id;
  document.title = historical ? "Qian03 · 历史收听报告" : `Qian03 的音乐${{ week: "一周", month: "一月", year: "一年" }[r.type]} · ${r.start}`;
  $("#report").hidden = false;
  history.replaceState(null, "", "#" + r.id);
  if (historical) {
    $("#partial").textContent = "已收录的全部历史";
    $("#delta").textContent = "从第一首到现在 · 历史收听报告";
    $("#profile-track small").textContent = "历史最佳单曲";
    $(".rank.albums h2").textContent = "专辑与其他发行";
    $(".legend span").textContent = "每月播放次数 · 日期可定位";
    $("#calendar-caption").textContent = `${calendarYear} 年 · 未收录日期显示为未覆盖；${r.uncertainDatePlays} 次跨日期记录仅计入总榜`;
    $("#clock").insertAdjacentHTML('beforeend', `<p class="note">时间可确定的 ${r.clockCount}/${r.total} 次播放；未将候选小时平均分配。</p>`);
    $("#facts .fact:nth-child(2) > small:last-child").textContent = "按整个历史日期跨度估算";
  }
  wireImages();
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
        `<option value="${r.id}">${r.type === "year" ? r.year + "年" : r.start + " — " + r.end}${r.complete ? "" : " · 部分"}</option>`,
    )
    .join("");
  current = visible.find((r) => r.id === id) || visible[0];
  if (current) {
    $("#status").textContent = "";
    render();
  } else {
    $("#report").hidden = true;
    $("#status").textContent = "还没有足够记录生成这一类报告。";
  }
}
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
  const b = e.target.closest("[data-item],[data-new]");
  if (!b) return;
  if (b.dataset.new)
    showItem(b.dataset.new, current.discovery[b.dataset.new].top);
  else {
    const [k, i] = b.dataset.item.split(":");
    showItem(k, current[k][Number(i)]);
  }
});
$("#compare-open").addEventListener("click", showCompare);
$(".dialog-close").addEventListener("click", () => $("#detail-dialog").close());
$("#detail-dialog").addEventListener("click", (e) => {
  if (e.target === $("#detail-dialog")) {
    const b = e.target.getBoundingClientRect();
    if (
      e.clientX < b.left ||
      e.clientX > b.right ||
      e.clientY < b.top ||
      e.clientY > b.bottom
    )
      e.target.close();
  }
});
$('[data-help="fingerprint"]').addEventListener("click", () =>
  openDialog(
    '<div class="dialog-body"><h2 id="dialog-title">收听指纹的计算方式</h2><p>一致性 = 有播放的天数 ÷ 本期天数。</p><p>发现率 = 归档中首次出现的艺术家数 ÷ 本期艺术家数。</p><p>歌曲多样性 = 不同歌曲数 ÷ 播放次数。</p><p>集中度 = 前五名艺术家的播放次数 ÷ 总次数。</p><p>重放率 =（总次数 − 不同歌曲数）÷ 总次数。</p><p class="note">这是独立实现的个人档案指标。Last.fm 的“丰富性”依赖社区标签，我们用“歌曲多样性”替代；没有全球平均值。</p></div>',
  ),
);
$("#calendar-year").addEventListener("change", (e) => {
  calendarYear = e.target.value;
  renderCalendar();
});
$("#heatmap").addEventListener("click", (e) => {
  const b = e.target.closest("[data-date]");
  if (b) showDay(b.dataset.date);
});
window.addEventListener("hashchange", () => {
  const id = location.hash.slice(1),
    r = data?.reports.find((r) => r.id === id);
  if (r) setType(r.type, id);
});
try {
  const responses = await Promise.all([
    fetch(historical ? "./data/history-report.json" : "./data/report.json", { cache: "no-cache" }),
    fetch("./data/portraits.json"),
  ]);
  if (!responses[0].ok) throw Error("report unavailable");
  data = await responses[0].json();
  if (responses[1].ok) portraits = await responses[1].json();
  updateCalendarYears();
  const id = location.hash.slice(1);
  setType(
    historical ? "all" : id.startsWith("year-")
      ? "year"
      : id.startsWith("month-")
        ? "month"
        : "week",
    id,
  );
  if (!historical) startLiveUpdates();
} catch (e) {
  console.error(e);
  $("#status").textContent = "报告加载失败，请刷新重试。";
}

function updateCalendarYears() {
  const years = [
    ...new Set((data.calendar || []).map((d) => d.date.slice(0, 4))),
  ]
    .sort()
    .reverse();
  $("#calendar-year").innerHTML = years
    .map((y) => `<option value="${y}">${y} 年</option>`)
    .join("");
}
function updateLiveStatus() {
  if (historical) {
    $("#coverage-note").textContent = `历史快照 · ${data.latest.slice(0,10)} · 专辑榜包含单曲、EP、现场等发行`;
    return;
  }
  const updated = new Date(data.generatedAt).toLocaleString("zh-CN", {
    timeZone: "Asia/Taipei",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const state =
    `数据更新于 ${updated} · 每 30 分钟更新` +
    (liveState === "offline" ? " · 连接暂不可用，稍后重试" : "");
  $("#coverage-note").textContent = state;
  if (current?.complete) {
    const button = document.createElement("button");
    button.className = "live-current";
    button.textContent = `查看本${{ week: "周", month: "月", year: "年" }[type]}`;
    button.addEventListener("click", () => setType(type));
    $("#coverage-note").append(" · 当前为历史报告 ", button);
  }
}
function applyLiveReport(next) {
  if ($("#detail-dialog").open) {
    pendingLiveReport = next;
    return;
  }
  if (next.generatedAt === data.generatedAt) return;
  const id = selectedReportId(data, next, type, current?.id);
  const scrollY = window.scrollY;
  data = next;
  updateCalendarYears();
  setType(type, id);
  window.scrollTo({ top: scrollY, behavior: "instant" });
}
$("#detail-dialog").addEventListener("close", () => {
  if (pendingLiveReport) {
    const next = pendingLiveReport;
    pendingLiveReport = null;
    applyLiveReport(next);
  }
});
async function startLiveUpdates() {
  const poller = createPoller({
    async load() {
      if (!startLiveUpdates.config) {
        const response = await fetch("./data/live.json", {
          cache: "no-store",
          signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) throw Error("Config unavailable");
        const config = await response.json();
        const endpoint = new URL(config.endpoint);
        if (endpoint.protocol !== "https:") throw Error("Invalid endpoint");
        startLiveUpdates.config = config;
      }
      const response = await fetch(startLiveUpdates.config.endpoint, {
        cache: "no-store",
        credentials: "omit",
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw Error("Live report unavailable");
      return response.json();
    },
    onData: applyLiveReport,
    onState(state) {
      liveState = state;
      if (state === "live") lastChecked = new Date();
      updateLiveStatus();
    },
  });
  document.addEventListener("visibilitychange", () => poller.refresh());
  window.addEventListener("online", () => poller.refresh());
  poller.refresh();
}
