import test from "node:test";
import assert from "node:assert/strict";
import { matchAppleTrack } from "../scripts/apple-metadata.mjs";
test("library lookup rejects covers and live variants, prefers the recorded album, rejects ambiguous editions", () => {
  const row = { artist: "A", track: "Song", album: "Original" };
  const song = {
    artistName: "A",
    trackName: "Song",
    collectionName: "Original",
    artworkUrl100: "https://example.com/art",
  };
  assert.equal(
    matchAppleTrack(row, [
      { ...song, artistName: "B" },
      { ...song, trackName: "Song (Live)" },
    ]),
    null,
  );
  assert.equal(
    matchAppleTrack(row, [{ ...song, collectionName: "Compilation" }, song]),
    song,
  );
  assert.equal(
    matchAppleTrack(row, [
      { ...song, collectionName: "One" },
      { ...song, collectionName: "Two" },
    ]),
    null,
  );
});
