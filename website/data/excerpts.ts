type Excerpt = {
  line: string;
  state: string;
  track: string;
  artist: string;
  writers: [string, ...string[]];
  source: string;
};

// Рабочая подборка для обложки и треклиста. Ассоциации выбраны для Ночи.
export const excerpts: Excerpt[] = [
  {
    line: 'IT WAS LATE AT NIGHT', state: 'Бессонница',
    track: 'Space Song', artist: 'Beach House', writers: ['Victoria Legrand', 'Alex Scally'],
    source: 'https://music.apple.com/us/song/997914096',
  },
  {
    line: 'MOON, A HOLE OF LIGHT', state: 'Созерцание',
    track: 'My Love Mine All Mine', artist: 'Mitski', writers: ['Mitski'],
    source: 'https://music.apple.com/us/song/1697335814',
  },
  {
    line: 'LIGHT REFLECTS FROM YOUR SHADOW', state: 'Зачарованность',
    track: 'Angels', artist: 'The xx', writers: ['Romy Madley Croft', 'Oliver Sim', 'Jamie Smith'],
    source: 'https://music.apple.com/gb/song/1851553981',
  },
  {
    line: 'I WANT A TICKET TO ANYWHERE', state: 'Жажда перемен',
    track: 'Fast Car', artist: 'Tracy Chapman', writers: ['Tracy Chapman'],
    source: 'https://music.apple.com/us/song/79565507',
  },
  {
    line: 'SWINGING IN THE BACKYARD', state: 'Беззаботность',
    track: 'Video Games', artist: 'Lana Del Rey', writers: ['Elizabeth Grant', 'Justin Parker'],
    source: 'https://music.apple.com/us/song/1442452472',
  },
  {
    line: 'PINK MOON IS ON ITS WAY', state: 'Предчувствие',
    track: 'Pink Moon', artist: 'Nick Drake', writers: ['Nick Drake'],
    source: 'https://music.apple.com/us/song/1443931286',
  },
  {
    line: 'I WANNA HOLD THE HAND INSIDE YOU', state: 'Близость',
    track: 'Fade Into You', artist: 'Mazzy Star', writers: ['Hope Sandoval', 'David Roback'],
    source: 'https://music.apple.com/us/song/1837993239',
  },
  {
    line: 'SOMEBODY ROLL THE WINDOWS DOWN', state: 'Смятение',
    track: 'Motion Sickness', artist: 'Phoebe Bridgers', writers: ['Phoebe Bridgers', 'Marshall Vore'],
    source: 'https://music.apple.com/us/song/1256607810',
  },
  {
    line: 'OH, TO SEE WITHOUT MY EYES', state: 'Изумление',
    track: 'Mystery of Love', artist: 'Sufjan Stevens', writers: ['Sufjan Stevens'],
    source: 'https://music.apple.com/us/song/1318981699',
  },
  {
    line: 'GROUND CONTROL TO MAJOR TOM', state: 'Отдалённость',
    track: 'Space Oddity', artist: 'David Bowie', writers: ['David Bowie'],
    source: 'https://music.apple.com/us/song/1675148677',
  },
  {
    line: 'YOU SAY YOU WANT YOUR FREEDOM', state: 'Принятие',
    track: 'Dreams', artist: 'Fleetwood Mac', writers: ['Stevie Nicks'],
    source: 'https://music.apple.com/us/song/1600139191',
  },
  {
    line: 'THE DRINK YOU SPILT ALL OVER ME', state: 'Неловкость',
    track: 'Ribs', artist: 'Lorde', writers: ['Ella Yelich-O’Connor', 'Joel Little'],
    source: 'https://music.apple.com/us/song/1867308483',
  },
  {
    line: 'I AM AS CONSTANT AS A NORTHERN STAR', state: 'Уверенность',
    track: 'A Case of You', artist: 'Joni Mitchell', writers: ['Joni Mitchell'],
    source: 'https://music.apple.com/us/song/1831746557',
  },
  {
    line: 'THE FRECKLES IN OUR EYES ARE MIRROR IMAGES', state: 'Родство',
    track: 'Such Great Heights', artist: 'The Postal Service', writers: ['Ben Gibbard', 'Jimmy Tamborello'],
    source: 'https://music.apple.com/us/song/20922894',
  },
  {
    line: 'STAY UP ALL NIGHT', state: 'Отсрочка',
    track: 'Between the Bars', artist: 'Elliott Smith', writers: ['Elliott Smith'],
    source: 'https://music.apple.com/us/song/1195209924',
  },
  {
    line: 'AND GET HIM TO SWAP OUR PLACES', state: 'Сопереживание',
    track: 'Running Up That Hill (A Deal with God)', artist: 'Kate Bush', writers: ['Kate Bush'],
    source: 'https://music.apple.com/us/song/1675375090',
  },
  {
    line: 'WHICH WILL YOU LOVE?', state: 'Нерешительность',
    track: 'Which Will', artist: 'Nick Drake', writers: ['Nick Drake'],
    source: 'https://music.apple.com/us/song/1567147192',
  },
  {
    line: 'HELLO DARKNESS, MY OLD FRIEND', state: 'Уединение',
    track: 'The Sound of Silence', artist: 'Simon & Garfunkel', writers: ['Paul Simon'],
    source: 'https://music.apple.com/us/song/703069391',
  },
  {
    line: 'WORDS ARE FLOWING OUT LIKE ENDLESS RAIN', state: 'Вдохновение',
    track: 'Across the Universe', artist: 'The Beatles', writers: ['John Lennon', 'Paul McCartney'],
    source: 'https://music.apple.com/us/song/1856287022',
  },
  {
    line: 'I COULD SEE FOR MILES, MILES, MILES', state: 'Ясность',
    track: 'Holocene', artist: 'Bon Iver', writers: ['Justin Vernon'],
    source: 'https://boniver.org/audio/bon-iver/',
  },
];
