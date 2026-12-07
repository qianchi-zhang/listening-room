const normalize = (s) =>
  String(s || "")
    .normalize("NFKC")
    .trim()
    .toLocaleLowerCase();
export function matchAppleTrack(row, results) {
  const candidates = results.filter(
    (x) =>
      x.artworkUrl100 &&
      normalize(x.artistName) === normalize(row.artist) &&
      normalize(x.trackName) === normalize(row.track),
  );
  const exact = candidates.find(
    (x) => normalize(x.collectionName) === normalize(row.album),
  );
  // Ambiguous editions are left unresolved instead of selecting the first search hit.
  return exact || (candidates.length === 1 ? candidates[0] : null);
}
export function appleMetadata(item) {
  return {
    genre: item.primaryGenreName,
    releaseDate: item.releaseDate,
    durationMs: item.trackTimeMillis,
    url: item.artworkUrl100?.replace("100x100bb", "600x600bb"),
    link: item.collectionViewUrl || item.trackViewUrl,
    catalogId: String(item.trackId),
  };
}
