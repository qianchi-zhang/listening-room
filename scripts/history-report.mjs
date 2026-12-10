import {aggregate, DAY, OFFSET, dateKey, midnight} from './report.mjs';

export function buildHistoryReport(records, metadata, totals) {
  const rows=[], hours=Array(24).fill(0);let uncertainDatePlays=0, clockCount=0;
  for(const r of records){
    if(r.media_type==='VIDEO'||r.content_kind==='instructional_video')continue;
    const n=r.play_count??1;
    const date=r.date_local||r.source_date||(r.timestamp_iso?dateKey(Date.parse(r.timestamp_iso)):null);
    if(!date)continue;
    // Daily buckets never become invented precise plays in the exported data.
    if((r.local_date_candidates?.length||0)>1){uncertainDatePlays+=n;continue;}
    const timestamp=r.timestamp_iso||date+'T12:00:00+08:00';
    for(let i=0;i<n;i++)rows.push({...r,timestamp_iso:timestamp});
    let hour=r.timestamp_iso?new Date(Date.parse(r.timestamp_iso)+OFFSET).getUTCHours():null;
    if(hour===null&&r.local_hour_candidates?.length===1)hour=Number(r.local_hour_candidates[0].slice(11,13));
    if(Number.isInteger(hour)){hours[hour]+=n;clockCount+=n;}
  }
  const meta=Object.fromEntries(Object.entries(metadata).map(([id,m])=>[id,{...m,url:m.image||m.url}]));
  const from=totals.from,to=totals.to;
  const r=aggregate(rows,midnight(from),midnight(to)+DAY,meta);
  const artwork={};
  for(const kind of ['artists','albums','tracks']){
    r[kind]=totals[kind].slice(0,20).map((x,i)=>{const appleId=kind+'-'+i;artwork[appleId]={url:x.image};return {name:x.name,artist:x.artist||'',count:x.plays,appleId,isNew:false};});
  }
  // Decade entries reference original catalog IDs; carry their verified cover URLs too.
  for(const d of r.decades){const id=d.topAlbum?.appleId;if(id&&meta[id])artwork[id]={url:meta[id].url};}
  r.total=totals.stats.plays;r.counts={artists:totals.stats.artists,albums:totals.stats.albums,tracks:totals.stats.tracks};
  r.durationMs=totals.stats.durationMs;r.durationCount=totals.stats.knownDurationPlays;
  r.hours=hours;r.clockCount=clockCount;r.uncertainDatePlays=uncertainDatePlays;
  r.id='all-history';r.type='all';r.start=from;r.end=to;r.complete=true;r.comparison=null;
  const genrePeriods=[];
  for(let y=Number(from.slice(0,4));y<=Number(to.slice(0,4));y++){
    const a=aggregate(rows,midnight(`${y}-01-01`),midnight(`${y+1}-01-01`),meta);
    genrePeriods.push({start:`${y}-01-01`,end:`${y}-12-31`,genres:a.genres});
  }
  // Absent dates are unknown coverage, not confirmed zero-play days.
  const calendar=r.daily.filter(d=>d.count>0);
  return {user:'Qian03',generatedAt:totals.generatedAt,timezone:'Asia/Taipei',source:'历史账本快照',earliest:from+'T00:00:00+08:00',latest:to+'T23:59:59+08:00',reports:[r],genrePeriods,calendar,artwork};
}
