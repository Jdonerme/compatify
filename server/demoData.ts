import { Song } from './song.ts';
import type { PlaylistSummary, SpotifyUser } from './spotify.ts';

export interface DemoLibraryBundle {
  user: SpotifyUser;
  playlists: PlaylistSummary[];
  savedTracks: Song[];
  playlistTracks: Record<string, Song[]>;
}

function makeSong(
  id: string,
  name: string,
  artists: string[],
  album: string,
  durationMs: number,
  isLocal = false,
): Song {
  return new Song({
    uri: isLocal ? `spotify:local:${id}` : `spotify:track:${id}`,
    name,
    artists,
    album,
    durationMs,
    isLocal,
  });
}

export function getDemoUser1(): DemoLibraryBundle {
  const savedTracks: Song[] = [
    makeSong('d1', 'Dreams - 2004 Remaster', ['Fleetwood Mac'], 'Rumours', 257800),
    makeSong('d2', 'Everlong', ['Foo Fighters'], 'The Colour And The Shape', 250546),
    makeSong('d3', 'Everlong - Acoustic Version', ['Foo Fighters'], 'Greatest Hits', 251900),
    makeSong('d4', 'Instant Crush (feat. Julian Casablancas)', ['Daft Punk'], 'Random Access Memories', 337560),
    makeSong('d5', 'Get Lucky (ft. Pharrell Williams)', ['Daft Punk'], 'Random Access Memories', 248413),
    makeSong('d6', 'Motion Sickness', ['Phoebe Bridgers'], 'Stranger in the Alps', 229773),
    makeSong('d7', 'Kyoto', ['Phoebe Bridgers'], 'Punisher', 184524),
    makeSong('d8', 'Redbone', ['Childish Gambino'], '"Awaken, My Love!"', 326933),
    makeSong('d9', 'Electric Feel', ['MGMT'], 'Oracular Spectacular', 229640),
    makeSong('d10', 'The Less I Know The Better', ['Tame Impala'], 'Currents', 216320),
    makeSong('d11', 'Let It Happen', ['Tame Impala'], 'Currents', 467586),
    makeSong('d12', 'Pink + White', ['Frank Ocean'], 'Blonde', 184516),
    makeSong('d13', 'Nights', ['Frank Ocean'], 'Blonde', 307151),
    makeSong('d14', 'Midnight City', ['M83'], "Hurry Up, We're Dreaming", 243960),
    makeSong('d15', 'House Demo Tape', ['Phoebe Bridgers'], 'Local Bootlegs', 194000, true),
    makeSong('d16', 'Reckoner', ['Radiohead'], 'In Rainbows', 290213),
    makeSong('d17', 'Weird Fishes / Arpeggi', ['Radiohead'], 'In Rainbows', 318186),
    makeSong('d18', 'Digital Love', ['Daft Punk'], 'Discovery', 298200),
  ];

  const roadTrip: Song[] = [
    makeSong('d1', 'Dreams - 2004 Remaster', ['Fleetwood Mac'], 'Rumours', 257800),
    makeSong('d9', 'Electric Feel', ['MGMT'], 'Oracular Spectacular', 229640),
    makeSong('d14', 'Midnight City', ['M83'], "Hurry Up, We're Dreaming", 243960),
    makeSong('d19', 'Mr. Brightside', ['The Killers'], 'Hot Fuss', 222973),
    makeSong('d20', 'Take On Me', ['a-ha'], 'Hunting High and Low', 225280),
  ];

  const lateNight: Song[] = [
    makeSong('d6', 'Motion Sickness', ['Phoebe Bridgers'], 'Stranger in the Alps', 229773),
    makeSong('d12', 'Pink + White', ['Frank Ocean'], 'Blonde', 184516),
    makeSong('d13', 'Nights', ['Frank Ocean'], 'Blonde', 307151),
    makeSong('d21', 'Space Song', ['Beach House'], 'Depression Cherry', 320466),
    makeSong('d22', 'Apocalypse', ['Cigarettes After Sex'], 'Cigarettes After Sex', 290616),
  ];

  return {
    user: { id: 'demo-alex', displayName: 'Alex', avatarUrl: null },
    playlists: [
      { id: 'demo-pl-roadtrip', name: 'Coast Highway Road Trip', trackCount: roadTrip.length, imageUrl: null },
      { id: 'demo-pl-latenight', name: '2AM Headphones', trackCount: lateNight.length, imageUrl: null },
    ],
    savedTracks,
    playlistTracks: {
      'demo-pl-roadtrip': roadTrip,
      'demo-pl-latenight': lateNight,
    },
  };
}

export function getDemoUser2(): DemoLibraryBundle {
  const savedTracks: Song[] = [
    makeSong('b1', 'Dreams', ['Fleetwood Mac'], 'Rumours (Super Deluxe)', 258100),
    makeSong('b2', 'Everlong (2011 Remaster)', ['Foo Fighters'], 'The Colour And The Shape (Deluxe)', 250700),
    makeSong('b3', 'Instant Crush', ['Daft Punk', 'Julian Casablancas'], 'Random Access Memories', 337560),
    makeSong('b4', 'Get Lucky', ['Daft Punk', 'Pharrell Williams'], 'Random Access Memories', 248600),
    makeSong('b5', 'Motion Sickness', ['Phoebe Bridgers'], 'Stranger in the Alps', 229773),
    makeSong('b6', 'The Less I Know The Better', ['Tame Impala'], 'Currents', 216320),
    makeSong('b7', 'Pink + White', ['Frank Ocean'], 'Blonde', 184516),
    makeSong('b8', 'Midnight City', ['M83'], "Hurry Up, We're Dreaming", 243960),
    makeSong('b9', 'House Demo Tape', ['Phoebe Bridgers'], 'Local Bootlegs', 194000, true),
    makeSong('b10', 'Borderline', ['Tame Impala'], 'The Slow Rush', 237800),
    makeSong('b11', 'Self Control', ['Frank Ocean'], 'Blonde', 249667),
    makeSong('b12', 'The Chain - 2004 Remaster', ['Fleetwood Mac'], 'Rumours', 270213),
    makeSong('b13', 'Scott Street', ['Phoebe Bridgers'], 'Stranger in the Alps', 305100),
    makeSong('b14', 'Harder, Better, Faster, Stronger', ['Daft Punk'], 'Discovery', 224693),
    makeSong('b15', 'Ribs', ['Lorde'], 'Pure Heroine', 258969),
    makeSong('b16', '505', ['Arctic Monkeys'], 'Favourite Worst Nightmare', 253586),
  ];

  const indieClassics: Song[] = [
    makeSong('b1', 'Dreams', ['Fleetwood Mac'], 'Rumours (Super Deluxe)', 258100),
    makeSong('b16', '505', ['Arctic Monkeys'], 'Favourite Worst Nightmare', 253586),
    makeSong('b17', 'Mr. Brightside', ['The Killers'], 'Hot Fuss (Deluxe)', 223100),
    makeSong('b18', 'Space Song', ['Beach House'], 'Depression Cherry', 320466),
    makeSong('b19', 'Kids', ['MGMT'], 'Oracular Spectacular', 302840),
  ];

  return {
    user: { id: 'demo-jordan', displayName: 'Jordan', avatarUrl: null },
    playlists: [
      { id: 'demo-pl-indie', name: 'Indie & Synth Essentials', trackCount: indieClassics.length, imageUrl: null },
    ],
    savedTracks,
    playlistTracks: {
      'demo-pl-indie': indieClassics,
    },
  };
}
