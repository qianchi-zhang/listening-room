import test from 'node:test';import assert from 'node:assert/strict';
import {aggregateHistory,mergeCurrent} from '../scripts/history.mjs';
test('history weights plays, keeps album versions separate, and excludes videos',()=>{
 const rows=[{artist:'A',track:'Song',album:'First',play_count:7,duration_ms:1000,date_local:'2021-01-01'}, {artist:'A',track:'Song',album:'Deluxe',play_count:2}, {artist:'B',track:'Song',album:'First',play_count:1}, {artist:'A',track:'Video',play_count:8,media_type:'VIDEO'}, {track:'N/A',play_count:1}];
 const r=aggregateHistory(rows);assert.equal(r.stats.plays,11);assert.equal(r.stats.excludedPlays,8);assert.equal(r.stats.durationMs,7000);assert.equal(r.stats.knownDurationPlays,7);assert.equal(r.stats.unknownIdentityPlays,1);assert.equal(r.tracks.length,2);assert.equal(r.tracks[0].plays,9);assert.equal(r.tracks[0].releases.length,2);assert.equal(r.artists[0].plays,9);assert.equal(r.albums.length,3);
 assert.ok(!JSON.stringify(r).includes('date_local'));
});
test('archive refresh preserves duplicate occurrences and original enriched rows',()=>{
 const original={artist:'A',track:'B',album:'C',timestamp_iso:'2026-12-09T00:00:00Z',source_partition:'online_snapshot',duration_ms:123};
 const row={artist:'A',track:'B',album:'C',timestamp_iso:original.timestamp_iso};
 const merged=mergeCurrent([original],[row,row]);assert.equal(merged.length,2);assert.equal(merged[0],original);assert.equal(merged[1].play_count,1);
});
test('unknown album does not produce a fictitious album ranking',()=>{const r=aggregateHistory([{artist:'A',track:'Song',play_count:3}]);assert.equal(r.artists[0].plays,3);assert.equal(r.tracks[0].plays,3);assert.equal(r.albums.length,0);assert.equal(r.stats.unknownAlbumPlays,3);});
