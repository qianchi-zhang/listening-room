import test from 'node:test';
import assert from 'node:assert/strict';
import {aggregateHistory} from '../scripts/history.mjs';
import {buildHistoryReport} from '../scripts/history-report.mjs';
import {resolveAlbums} from '../scripts/history-albums.mjs';
test('history reports preserve weighted totals without inventing hours or allocating uncertain dates',()=>{
 const rows=[{artist:'A',track:'Song',album:'Album',date_local:'2025-01-01',play_count:3,duration_ms:2000,local_hour_candidates:['2025-01-01T18:00+0800']},{artist:'A',track:'Song',album:'Album',date_local:'2025-01-02',play_count:2,local_date_candidates:['2025-01-02','2025-01-03']},{artist:'B',track:'Second',album:'Other',timestamp_iso:'2025-01-03T17:00:00Z',play_count:1}];
 const totals=aggregateHistory(rows);const out=buildHistoryReport(rows,{},totals);const r=out.reports[0];
 assert.equal(r.total,6);assert.equal(r.uncertainDatePlays,2);assert.equal(r.clockCount,4);assert.equal(r.hours[18],3);assert.equal(r.hours[1],1);assert.equal(r.daily.reduce((s,d)=>s+d.count,0),4);assert.equal(out.calendar.find(d=>d.date==='2025-01-04').count,1);assert.equal(out.calendar.some(d=>d.date==='2025-01-02'),false);assert.equal(r.durationMs,6000);
 assert.equal(JSON.stringify(out).includes('timestamp_iso'),false);
});
test('release identity joins proven catalog aliases but preserves ambiguous names and absent albums',()=>{
 const matches=[{artist:'A',album:'Live',_apple_raw_album:'Concert Live',_apple_album_id:'1',release_group_mbid:'rg'},{artist:'A',album:'Studio',_apple_album_id:'2'}];
 const input=[{artist:'A',track:'Song',album:'Concert Live'},{artist:'A',track:'Song',album:'Live'},{artist:'A',track:'Song',album:'Studio'},{artist:'A',track:'Song',album:'',catalog_id:'3',duration_evidence:{album:'Studio'}}];
 const result=resolveAlbums(input,matches);assert.equal(result[0].album_identity,result[1].album_identity);assert.notEqual(result[0].album_identity,result[2].album_identity);assert.equal(result[3].album,'');assert.equal(input[0].album,'Concert Live');
 const exact=resolveAlbums(input,matches,undefined,{'3':{artist:'A',track:'Song',album:'Studio'}});assert.equal(exact[3].album,'Studio');
});
