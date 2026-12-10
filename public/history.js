const $=id=>document.getElementById(id), fmt=n=>n.toLocaleString('zh-CN');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={artists:'艺人',albums:'专辑与其他发行',tracks:'歌曲'}, colors={artists:'#ffcace',albums:'#c490ff',tracks:'#51ffc5'};
let data,type='artists',sort='plays',query='',page=1,opener=null;const pageSize=50;
const hours=ms=>`${(ms/3600000).toLocaleString('zh-CN',{maximumFractionDigits:1})} 小时`;
const safeImage=url=>typeof url==='string'&&/^https:\/\/(?:[^/]+\.)?(?:mzstatic\.com|lastfm-img\.freetls\.fastly\.net)\//.test(url)?url:null;
function artwork(item,context='row') {
 const image=safeImage(item.image), initial=[...item.name.trim()][0]||'♪';
 return image?`<img src="${esc(image)}" alt="" loading="${context==='podium'?'eager':'lazy'}" referrerpolicy="no-referrer"><span class="art-fallback" hidden aria-hidden="true">${esc(initial)}</span>`:`<span class="art-fallback" aria-hidden="true">${esc(initial)}</span>`;
}
function bindImageFallback(root){for(const img of root.querySelectorAll('img'))img.addEventListener('error',()=>{img.hidden=true;if(img.nextElementSibling)img.nextElementSibling.hidden=false;},{once:true});}
const subtitle=item=>type==='artists'?`${fmt(item.tracks)} 首歌曲 · ${fmt(item.albums)} 项发行`:type==='albums'?item.artist:`${item.artist}${item.album?' · '+item.album:''}`;
function value(item){return sort==='plays'?fmt(item.plays):hours(item.durationMs);}
function ordered(){return [...data[type]].sort((a,b)=>b[sort]-a[sort]||b.plays-a.plays||a.name.localeCompare(b.name,'zh-Hant'));}
function showDetail(item,kind){
 opener=document.activeElement;
 const related=kind==='artists'?data.tracks.filter(t=>t.artistId===item.id).slice(0,10):kind==='albums'?data.tracks.flatMap(t=>{const release=t.releases.find(r=>r.albumId===item.id);return release?[{...t,plays:release.plays}]:[];}).sort((a,b)=>b.plays-a.plays):[];
 const lines=items=>items.map(x=>`<div class="detail-line"><span>${esc(x.name||'未识别专辑')}</span><span>${fmt(x.plays)} 次</span></div>`).join('');
 $('detail-content').innerHTML=`<div class="detail-hero"><div class="detail-art">${artwork(item)}</div><div><p>${esc(labels[kind])}</p><h2 id="detail-name">${esc(item.name)}</h2>${item.artist?`<p>${esc(item.artist)}</p>`:''}<b>${fmt(item.plays)} 次播放</b><p>估算收听 ${hours(item.durationMs)}</p>${item.knownDurationPlays<item.plays?`<p>${fmt(item.plays-item.knownDurationPlays)} 次播放的曲长尚未确认</p>`:''}</div></div>${related.length?`<h3 class="detail-section">${kind==='artists'?'最常听的歌曲':'专辑内歌曲'}</h3>${lines(related)}`:''}${kind==='tracks'?`<h3 class="detail-section">收听过的专辑版本</h3>${lines(item.releases)}`:''}`;
 bindImageFallback($('detail-content'));
 if(!$('history-detail').open)$('history-detail').showModal();
}
function render(){
 document.documentElement.style.setProperty('--accent',colors[type]);
 for(const b of document.querySelectorAll('[data-type]'))b.setAttribute('aria-pressed',String(b.dataset.type===type));
 const all=ordered(), needle=query.normalize('NFKC').toLowerCase().trim();
 const filtered=all.map((item,index)=>({item,rank:index+1})).filter(({item})=>[item.name,item.artist,...(item.releases||[]).map(r=>r.name)].filter(Boolean).join(' ').normalize('NFKC').toLowerCase().includes(needle));
 const pages=Math.max(1,Math.ceil(filtered.length/pageSize));page=Math.min(page,pages);
 $('podium').hidden=!!needle;
 $('podium').innerHTML=all.slice(0,3).map((item,i)=>`<button class="podium-card" data-id="${esc(item.id)}" aria-label="查看${esc(item.name)}的收听详情"><span class="podium-art">${artwork(item,'podium')}<span class="podium-number">${String(i+1).padStart(2,'0')}</span></span><span class="podium-copy"><strong>${esc(item.name)}</strong><small>${esc(subtitle(item))}</small><b>${value(item)}<span>${sort==='plays'?'次播放':'估算收听'}</span></b></span></button>`).join('');
 $('list-title').textContent='全部'+labels[type];$('result-count').textContent=`${needle?'找到':'共'} ${fmt(filtered.length)} ${type==='albums'?'张':type==='tracks'?'首':'位'}${labels[type]}${needle?' · 保留总榜排名':''}`;
 const max=all[0]?.[sort]||1;
 $('ranking-list').innerHTML=filtered.slice((page-1)*pageSize,page*pageSize).map(({item,rank})=>`<button class="rank-row" data-id="${esc(item.id)}" style="--bar:${Math.max(0,Math.min(100,item[sort]/max*100))}%" aria-label="第${rank}名，${esc(item.name)}，${fmt(item.plays)}次播放，查看详情"><span class="rank-number">${rank}</span><span class="rank-image ${type==='artists'?'artist':''}">${artwork(item)}</span><span><span class="rank-name">${esc(item.name)}</span><span class="rank-subtitle">${esc(subtitle(item))}</span></span><span class="rank-value">${value(item)}<small>${sort==='plays'?'次播放':'估算收听'}</small></span></button>`).join('')||'<p class="empty-result">没有找到相关记录，换个名字试试。</p>';
 $('page-prev').disabled=page===1;$('page-next').disabled=page===pages;$('page-label').textContent=`${page} / ${pages} 页`;
 $('ranking-note').textContent=(type==='albums'?`${fmt(data.stats.unknownAlbumPlays)} 次播放缺少专辑名称，未计入专辑榜。 `:type==='tracks'?'同艺人、同歌名合并计数；不同名称的现场版、混音版分别保留。 ':'')+`仅统计音频，MV 和教程不计入。${fmt(data.stats.unknownIdentityPlays)} 次播放尚未识别歌曲。时长按完整曲长估算，${fmt(data.stats.plays-data.stats.knownDurationPlays)} 次缺少曲长。`;
 for(const root of [$('podium'),$('ranking-list')]){bindImageFallback(root);for(const button of root.querySelectorAll('[data-id]'))button.addEventListener('click',()=>showDetail(data[type].find(x=>x.id===button.dataset.id),type));}
}
function saveLocation(){const p=new URLSearchParams({type});if(sort!=='plays')p.set('sort',sort);if(query)p.set('q',query);history.replaceState(null,'','#'+p);}
for(const b of document.querySelectorAll('[data-type]'))b.addEventListener('click',()=>{type=b.dataset.type;page=1;saveLocation();render();});
$('history-sort').addEventListener('change',e=>{sort=e.target.value;page=1;saveLocation();render();});
$('history-search').addEventListener('input',e=>{query=e.target.value;page=1;saveLocation();render();});
for(const [id,step] of [['page-prev',-1],['page-next',1]])$(id).addEventListener('click',()=>{page+=step;render();$('list-title').scrollIntoView({block:'start',behavior:'smooth'});});
$('detail-close').addEventListener('click',()=>$('history-detail').close());
$('history-detail').addEventListener('click',e=>{if(e.target===$('history-detail')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();}});
$('history-detail').addEventListener('close',()=>opener?.focus());
try{
 const response=await fetch('./data/history.json',{cache:'no-cache'});if(!response.ok)throw Error('HTTP '+response.status);data=await response.json();if(data.schemaVersion!==1||!Array.isArray(data.tracks))throw Error('Unsupported history');
 const params=new URLSearchParams(location.hash.slice(1));if(labels[params.get('type')])type=params.get('type');if(params.get('sort')==='durationMs')sort='durationMs';query=params.get('q')||'';
 $('history-sort').value=sort;$('history-search').value=query;
 $('coverage').textContent=`${data.from.replaceAll('-','/')} — ${data.to.replaceAll('-','/')} · 已收录历史`;
 $('history-stats').innerHTML=[[fmt(data.stats.plays),'次音频播放'],[fmt(data.stats.artists),'位艺人'],[fmt(data.stats.tracks),'首歌曲'],[(data.stats.durationMs/3600000).toLocaleString('zh-CN',{maximumFractionDigits:1}),'估算收听时长 · 小时']].map(([n,label])=>`<div><strong>${n}</strong><span>${label}</span></div>`).join('');
 $('snapshot-date').textContent=`历史快照 · 更新于 ${new Date(data.generatedAt).toLocaleString('zh-CN',{timeZone:'Asia/Taipei',hour12:false})}`;
 $('history-status').hidden=true;$('history-content').hidden=false;render();
}catch(error){$('history-status').textContent='历史榜单暂时加载失败，请刷新页面重试。';$('coverage').textContent='历史收听榜单';}
