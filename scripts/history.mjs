// Pure aggregation: weighted historical buckets and exact plays share one counting rule.
export const normalize = value => String(value || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
const id = (...parts) => JSON.stringify(parts.map(normalize));
export function mergeCurrent(history, current) {
  const remaining = new Map();
  const key = r => id(r.timestamp_iso, r.artist, r.track, r.album);
  for (const r of history.filter(r => r.source_partition === 'online_snapshot')) remaining.set(key(r), (remaining.get(key(r)) || 0) + 1);
  const added = [];
  for (const r of current) {
    const k = key(r), n = remaining.get(k) || 0;
    if (n) remaining.set(k, n - 1);
    else added.push({...r, play_count: 1, media_type: 'AUDIO', source_partition: 'current_archive'});
  }
  return [...history, ...added];
}
export function aggregateHistory(records, metadata = {}) {
  const artists = new Map(), albums = new Map(), tracks = new Map();
  let plays = 0, knownDurationPlays = 0, durationMs = 0, unknownIdentityPlays = 0, unknownAlbumPlays = 0, excludedPlays = 0;
  const dates = [];
  const add = (map, key, info, count, length) => {
    let item = map.get(key);
    if (!item) { item = {id:key, ...info, plays:0, durationMs:0, knownDurationPlays:0}; map.set(key,item); }
    item.plays += count;
    if (length) { item.durationMs += length * count; item.knownDurationPlays += count; }
    if (!item.image && info.image) item.image = info.image;
    return item;
  };
  for (const r of records) {
    const count = r.play_count ?? 1;
    if (!Number.isInteger(count) || count < 1) throw Error('Invalid historical play weight');
    if (r.media_type === 'VIDEO' || r.content_kind === 'instructional_video') { excludedPlays += count; continue; }
    plays += count;
    const date = r.date_local || r.source_date || r.timestamp_local?.slice(0,10) || (r.timestamp_iso ? new Date(Date.parse(r.timestamp_iso)+8*3600000).toISOString().slice(0,10) : null);
    if (date) dates.push(date);
    const meta = metadata[r.catalog_id || r.track_id] || {};
    const length = r.duration_ms > 0 ? r.duration_ms : meta.durationMs > 0 ? meta.durationMs : null;
    if (length) { durationMs += length * count; knownDurationPlays += count; }
    if (!r.artist || !r.track || normalize(r.track) === 'n/a') { unknownIdentityPlays += count; continue; }
    const artistId = id(r.artist), trackId = id(r.artist,r.track), albumId = r.album ? r.album_identity || id(r.album_artist || r.artist,r.album) : null;
    add(artists, artistId, {name:r.artist}, count, length);
    if (albumId) add(albums, albumId, {name:r.album, artist:r.album_artist || r.artist, artistId:id(r.album_artist || r.artist), image:meta.image || null}, count, length);
    else unknownAlbumPlays += count;
    const song = add(tracks, trackId, {name:r.track, artist:r.artist, artistId, album:r.album || '', albumId, image:meta.image || null, releases:[]}, count, length);
    let release=song.releases.find(x=>x.albumId===albumId);
    if (!release) { release={albumId, name:r.album || '', plays:0, durationMs:0, knownDurationPlays:0}; song.releases.push(release); }
    release.plays+=count; if(length){release.durationMs+=length*count;release.knownDurationPlays+=count;}
  }
  const sorted = map => [...map.values()].sort((a,b)=>b.plays-a.plays || a.name.localeCompare(b.name,'zh-Hant'));
  const allTracks = sorted(tracks), allAlbums = sorted(albums), allArtists = sorted(artists);
  for (const a of allArtists) { a.tracks = allTracks.filter(t=>t.artistId===a.id).length; a.albums = allAlbums.filter(t=>t.artistId===a.id).length; }
  return {schemaVersion:1, generatedAt:new Date().toISOString(), from:dates.sort()[0], to:dates.at(-1),
    stats:{plays, knownDurationPlays, durationMs, unknownIdentityPlays, unknownAlbumPlays, excludedPlays, artists:artists.size, albums:albums.size, tracks:tracks.size},
    artists:allArtists, albums:allAlbums, tracks:allTracks};
}
