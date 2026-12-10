import fs from 'node:fs/promises';
import {resolveAlbums} from './history-albums.mjs';
import {buildHistoryReport} from './history-report.mjs';
import {aggregateHistory, mergeCurrent} from './history.mjs';
const read = async path => JSON.parse(await fs.readFile(path,'utf8'));
const base = await read('.private/combined-history/ledger.json');
const current = await read('.private/history-current.json').catch(()=>[]);
let records = mergeCurrent(base,current);
const catalog = {};
const metadata = {};
for (const [key,value] of Object.entries(await read('.private/apple-metadata.json').catch(()=>({})))) metadata[key] = {...value,image:value.url || null};
// Reuse verified catalog artwork already downloaded during local matching; no new catalog requests.
const collect = v => {
  if (!v || typeof v !== 'object') return;
  if (v.type === 'songs' && v.attributes) {
    const a=v.attributes;
    catalog[v.id]={album:a.albumName,artist:a.artistName,track:a.name};
    const image=a.artwork?.url?.replace('{w}','300').replace('{h}','300');
    metadata[v.id] = {...metadata[v.id], genre:a.genreNames?.[0],releaseDate:a.releaseDate, ...(image?{image}:{}), ...(a.durationInMillis?{durationMs:a.durationInMillis}:{})};
  }
  if (Array.isArray(v)) v.forEach(collect);
  else for (const [k,x] of Object.entries(v)) if (['data','results','songs','relationships','tracks','items'].includes(k)) collect(x);
};
for (const dir of ['.private/apple-history/cache','.private/apple-history/duration-enrichment/duration-search','.private/lastfm-gap/duration-search','.private/lastfm-boundary/duration-search']) {
  for (const file of await fs.readdir(dir).catch(()=>[])) {
    if (!file.endsWith('.json')) continue;
    try { const data=await read(dir+'/'+file); collect(data.body?JSON.parse(data.body):data); } catch {}
  }
}
const matches=[];
for(const file of await fs.readdir('.private/apple-history/matches')) { const m=await read('.private/apple-history/matches/'+file); if(m.result)matches.push(m.result); }
const algorithm=await fs.readFile('.private/apple-history/algorithm-0.3.129.js','utf8');
const chinese=JSON.parse(algorithm.match(/var CHINESE_COMPARISON_MAP = (\{[^\n]+\});/)[1]);
const fold=s=>[...String(s).normalize('NFKC')].map(c=>chinese[c]||c).join('').toLowerCase().replace(/\s/g,'');
records=resolveAlbums(records,matches,fold,catalog);
// A duration-only match may select another issue. Do not use that issue's cover as the original album cover.
const report = aggregateHistory(records,metadata);
const portraits = await read('public/data/portraits.json');
for (const a of report.artists) { const image=portraits[a.name]; a.image=image?(image.startsWith('https://')?image:`https://lastfm-img.freetls.fastly.net/i/u/300x300/${image}.jpg`):null; }
report.snapshot = {label:'历史账本快照', currentArchiveAdded:records.length-base.length};
await fs.writeFile('public/data/history.json',JSON.stringify(report));
await fs.mkdir('.private/history-page',{recursive:true});
await fs.writeFile('.private/history-page/build-audit.json',JSON.stringify({records:records.length,baseRecords:base.length,currentArchiveAdded:records.length-base.length,stats:report.stats,artwork:{artists:report.artists.filter(x=>x.image).length,albums:report.albums.filter(x=>x.image).length,tracks:report.tracks.filter(x=>x.image).length}},null,2));
console.log(JSON.stringify({stats:report.stats,range:[report.from,report.to],currentArchiveAdded:report.snapshot.currentArchiveAdded}));

await fs.writeFile('public/data/history-report.json',JSON.stringify(buildHistoryReport(records,metadata,report)));
