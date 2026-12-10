// Resolve release aliases using completed production matches, never duration-only candidates.
export function resolveAlbums(records, matches, fold = s => s.normalize('NFKC').toLowerCase().replace(/\s/g,''), catalog = {}) {
  const parent = new Map(), info = new Map(), aliases = new Map();
  const root = x => {if(!parent.has(x))parent.set(x,x);const p=parent.get(x);if(p!==x)parent.set(x,root(p));return parent.get(x);};
  const join=(a,b)=>parent.set(root(b),root(a));
  const alias=(artist,name)=>JSON.stringify([fold(artist||''),fold(name||'')]);
  for(const m of matches){
    if(!m.album)continue;
    const artist=m.album_artist||m.artist;
    const mb=m.release_group_mbid||m._musicbrainz_identity_diagnostics?.release_group_mbid;
    const apple=m._apple_album_id;
    const key=mb?'mb:'+mb:apple?'am:'+apple:'name:'+alias(artist,m.album);
    root(key);if(mb&&apple)join(key,'am:'+apple);
    if(!info.has(key)||mb)info.set(key,{album:m.album,album_artist:artist});
    for(const name of [m.album,m._apple_raw_album].filter(Boolean)){
      const a=alias(artist,name);if(!aliases.has(a))aliases.set(a,new Set());aliases.get(a).add(key);
    }
  }
  const canonical=new Map();
  for(const [key,value] of info){const r=root(key);if(!canonical.has(r)||key.startsWith('mb:'))canonical.set(r,value);}
  const resolved=records.map(r=>{
    let album=r.album, basis=null;
    // Only an exact original catalog lookup can fill a missing issue automatically.
    const c=catalog[r.catalog_id||r.track_id];
    if(!album&&c?.album&&fold(c.artist||'')===fold(r.artist||'')&&fold(c.track||'')===fold(r.track||'')) {album=c.album;basis='exact_catalog';}
    if(!album)return r;
    const keys=aliases.get(alias(r.album_artist||r.artist,album));
    const roots=keys?new Set([...keys].map(root)):new Set();
    if(roots.size!==1)return {...r,album,...(basis?{album_resolution:basis}:{})};
    const key=[...roots][0], value=canonical.get(key);
    return {...r,...value,album_identity:key,album_resolution:basis||'production_release_alias'};
  });
  return resolved;
}
