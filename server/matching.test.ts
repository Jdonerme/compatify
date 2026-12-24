import test from 'node:test';
import assert from 'node:assert/strict';
import { Song, createSongFromSpotifyTrack, simpleString } from './song.ts';
import { compareLibraries, intersectionWithVersions } from './algs.ts';

test('simpleString normalizes accents, punctuation, and extra spaces', () => {
  assert.equal(simpleString('Beyoncé — Halo!'), 'beyonce halo');
  assert.equal(simpleString('  Daft   Punk  '), 'daft punk');
});

test('remaster and deluxe versions deduplicate as the exact same song', () => {
  const studio = new Song({
    uri: 'spotify:track:1',
    name: 'Dreams',
    artists: ['Fleetwood Mac'],
    album: 'Rumours',
    durationMs: 257800,
  });
  const remaster = new Song({
    uri: 'spotify:track:2',
    name: 'Dreams - 2004 Remaster',
    artists: ['Fleetwood Mac'],
    album: 'Rumours (Super Deluxe)',
    durationMs: 258200,
  });

  assert.equal(studio.canonicalId, remaster.canonicalId);
  assert.equal(studio.isSameVersion(remaster), true);

  const result = compareLibraries([studio], [remaster]);
  assert.equal(result.uniqueMatchedCount, 1);
  assert.equal(result.totalMatchedVersions, 1);
  assert.equal(result.overlapScore, 100);
});

test('distinct versions are ALL included for playlist export but counted ONCE for stats & score', () => {
  const studioA = new Song({
    uri: 'spotify:track:10',
    name: 'Everlong',
    artists: ['Foo Fighters'],
    album: 'The Colour And The Shape',
    durationMs: 250000,
  });
  const acousticA = new Song({
    uri: 'spotify:track:11',
    name: 'Everlong - Acoustic Version',
    artists: ['Foo Fighters'],
    album: 'Greatest Hits',
    durationMs: 252000,
  });
  const otherA = new Song({
    uri: 'spotify:track:12',
    name: 'Learn to Fly',
    artists: ['Foo Fighters'],
    album: 'There Is Nothing Left to Lose',
    durationMs: 235000,
  });

  const studioB = new Song({
    uri: 'spotify:track:20',
    name: 'Everlong (2011 Remaster)',
    artists: ['Foo Fighters'],
    album: 'The Colour And The Shape (Deluxe)',
    durationMs: 250400,
  });
  const otherB = new Song({
    uri: 'spotify:track:21',
    name: 'Time',
    artists: ['Pink Floyd'],
    album: 'Dark Side of the Moon',
    durationMs: 413000,
  });

  const matched = intersectionWithVersions(
    [studioA, acousticA, otherA],
    [studioB, otherB],
  );
  // Both Studio and Acoustic versions are included for the shared playlist
  assert.equal(matched.length, 2);
  assert.equal(matched.filter((m) => m.isAlternateVersion).length, 1);

  const summary = compareLibraries(
    [studioA, acousticA, otherA],
    [studioB, otherB],
  );
  // Only counted ONCE in matched song count, artist count, and compatibility score
  assert.equal(summary.uniqueMatchedCount, 1);
  assert.equal(summary.totalMatchedVersions, 2);
  assert.equal(summary.overlapScore, 50); // 1 shared out of min(2, 2)
  assert.equal(summary.topArtists[0]?.name, 'Foo Fighters');
  assert.equal(summary.topArtists[0]?.count, 1);

  // Exclusive recommendations prioritize shared-artist tracks first
  assert.equal(summary.recommendationsForUser2[0]?.name, 'Learn to Fly');
  assert.equal(summary.recommendationsForUser2[0]?.matchesOtherUserArtist, true);
  assert.equal(summary.recommendationsForUser1[0]?.name, 'Time');
});

test('featured artists in (ft. ...) and [feat. ...] match credited collaborations', () => {
  const titleFeat = new Song({
    uri: 'spotify:track:30',
    name: 'Get Lucky (ft. Pharrell Williams)',
    artists: ['Daft Punk'],
    album: 'Random Access Memories',
    durationMs: 248000,
  });
  const creditedFeat = new Song({
    uri: 'spotify:track:31',
    name: 'Get Lucky',
    artists: ['Daft Punk', 'Pharrell Williams'],
    album: 'Random Access Memories',
    durationMs: 248500,
  });

  assert.equal(titleFeat.canonicalId, creditedFeat.canonicalId);
  assert.equal(titleFeat.isSameVersion(creditedFeat), true);
});

test('null or malformed Spotify track payloads are skipped safely', () => {
  assert.equal(createSongFromSpotifyTrack(null), null);
  assert.equal(createSongFromSpotifyTrack({}), null);
});
