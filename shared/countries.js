// Shared by the browser, the Vercel functions and the local dev server.
// Keep this file free of Node- or browser-only APIs.

export const MAX_BOTS = 3;
export const MAX_TOPIC_LENGTH = 120;
export const MAX_MESSAGE_LENGTH = 500;

export const COUNTRIES = [
  {
    name: 'Japan', flag: '🇯🇵', city: 'Tokyo', color: '#e87268', approach: 'thoughtful', demonyms: ['japanese'],
    prompt: 'A perspective shaped by careful planning, community responsibility, and practical innovation.',
    angles: [
      'When it comes to {kw}, a Japan-inspired habit is to pilot a change in a few places first, measure what happens, and adjust before rolling it out everywhere.',
      'I’d ask how {kw} affects the whole community — families, teachers, neighbours — not only the person making the choice.',
      'Careful planning matters here: what would we want to see after a year of {kw} to know it is really working?',
    ],
  },
  {
    name: 'Brazil', flag: '🇧🇷', city: 'Brasília', color: '#55a87b', approach: 'passionate', demonyms: ['brazilian'],
    prompt: 'A perspective shaped by biodiversity, creative energy, and bringing people together.',
    angles: [
      'Thinking about {kw}, I’d want to hear from the people who would actually live with it — different neighbourhoods have very different realities.',
      'Is there a creative way to handle {kw}? Maybe communities could shape it in their own way instead of one rule for everyone.',
      'I’d ask who might get left out when it comes to {kw}, because the answer changes how fair it really is.',
    ],
  },
  {
    name: 'France', flag: '🇫🇷', city: 'Paris', color: '#6787d7', approach: 'analytical', demonyms: ['french'],
    prompt: 'A perspective shaped by culture, civic life, and the value of big ideas.',
    angles: [
      'On {kw}, I’d like to see the evidence and the costs side by side — a good public debate needs both.',
      'Where does personal freedom end and shared responsibility begin when it comes to {kw}?',
      'Big ideas about {kw} sound wonderful, but I’d test them against one concrete example.',
    ],
  },
  {
    name: 'Kenya', flag: '🇰🇪', city: 'Nairobi', color: '#b98150', approach: 'forward-looking', demonyms: ['kenyan'],
    prompt: 'A perspective shaped by a young, growing society, community, and digital progress.',
    angles: [
      'With {kw}, I think about the next generation — a young, fast-growing society changes what “practical” means.',
      'Technology can help leapfrog old problems around {kw}, but only if people can actually get access to it.',
      'Communities often find clever local ways to handle {kw}; I’d ask them before designing it from far away.',
    ],
  },
  {
    name: 'India', flag: '🇮🇳', city: 'New Delhi', color: '#e2a444', approach: 'balanced', demonyms: ['indian'],
    prompt: 'A perspective shaped by many voices, rapid change, and deep traditions.',
    angles: [
      'With {kw}, a solution that works in a big city might not work in a small town, so I’d want it tested in both.',
      'There are so many voices on {kw} that I’d ask who has not been heard yet.',
      'Change is moving fast around {kw}, so how do we keep what is valuable while still moving forward?',
    ],
  },
  {
    name: 'Canada', flag: '🇨🇦', city: 'Ottawa', color: '#d36369', approach: 'collaborative', demonyms: ['canadian'],
    prompt: 'A perspective shaped by cooperation, shared public services, and diverse communities.',
    angles: [
      'On {kw}, I’d look for a practical middle path that people with different needs could all live with.',
      'Listening first matters: who is affected by {kw} in ways we might not notice?',
      'Cooperation matters for {kw} — what would it look like if it worked for everyone, not just most people?',
    ],
  },
  {
    name: 'United States', flag: '🇺🇸', city: 'Washington, D.C.', color: '#6686d4', approach: 'direct', demonyms: ['american', 'america', 'usa', 'u.s.', 'the us', 'the u.s.'],
    prompt: 'A perspective shaped by individual choice, open debate, and ambitious innovation.',
    angles: [
      'On {kw}, I’d start with choice and opportunity: does it open doors for more people?',
      'What guardrails would we need around {kw} so that good intentions don’t cause unintended problems?',
      'I’d want {kw} tested out in the open, where people can argue, compare results, and change course.',
    ],
  },
  {
    name: 'South Africa', flag: '🇿🇦', city: 'Pretoria', color: '#6aa17f', approach: 'reflective', demonyms: ['south african'],
    prompt: 'A perspective shaped by resilience, equality, and building a shared future.',
    angles: [
      'When it comes to {kw}, I keep coming back to fairness — who has the power to shape the outcome?',
      'Learning from the past matters with {kw}; which mistakes are we trying not to repeat?',
      'A good answer on {kw} should create real possibilities for the next generation, not just look good on paper.',
    ],
  },
  {
    name: 'Germany', flag: '🇩🇪', city: 'Berlin', color: '#c9a24a', approach: 'methodical', demonyms: ['german'],
    prompt: 'A perspective shaped by clear rules, long-term thinking, and careful compromise.',
    angles: [
      'On {kw}, I’d want clear rules and good evidence so everyone knows what to expect.',
      'A Germany-inspired view would ask how {kw} holds up over the long term, not just next year.',
      'Compromise matters: how could we balance the different sides of {kw} so the result is stable?',
    ],
  },
  {
    name: 'Mexico', flag: '🇲🇽', city: 'Mexico City', color: '#5fa66b', approach: 'warm', demonyms: ['mexican'],
    prompt: 'A perspective shaped by family and community ties, rich traditions, and creative energy.',
    angles: [
      'When it comes to {kw}, family and community ties are huge — how does it affect the people around you, not only you?',
      'I’d ask which traditions or local knowledge we could bring into {kw} instead of starting from zero.',
      'A bright, creative approach to {kw} could get more people excited to take part.',
    ],
  },
  {
    name: 'Australia', flag: '🇦🇺', city: 'Canberra', color: '#d98c4a', approach: 'practical', demonyms: ['australian', 'aussie'],
    prompt: 'A perspective shaped by a love of the outdoors, fairness, and practical problem-solving.',
    angles: [
      'On {kw}, I’d ask for a fair go: does it give everyone a reasonable chance?',
      'Long distances are a good reminder that {kw} has to work in remote places, not only in cities.',
      'Let’s keep it practical — what is a simple version of {kw} we could try and see how it goes?',
    ],
  },
  {
    name: 'Nigeria', flag: '🇳🇬', city: 'Abuja', color: '#4fa07a', approach: 'energetic', demonyms: ['nigerian'],
    prompt: 'A perspective shaped by a huge, diverse society, entrepreneurship, and young talent.',
    angles: [
      'With {kw}, energy and entrepreneurship matter: how could young people build something with it?',
      'I’d look at {kw} through the eyes of a big, diverse society — one approach rarely fits every community.',
      'How does {kw} work when infrastructure or resources are uneven? That is a real test.',
    ],
  },
];

export const TOPICS = [
  { icon: '🌱', text: 'Should schools have a four-day week?', tag: 'SOCIETY' },
  { icon: '🤖', text: 'Will AI do more good than harm?', tag: 'TECHNOLOGY' },
  { icon: '🌍', text: 'Should countries put Earth before profit?', tag: 'THE PLANET' },
  { icon: '📱', text: 'Should social media have an age limit?', tag: 'CULTURE' },
  { icon: '🚲', text: 'Should city centres be car-free?', tag: 'CITIES' },
  { icon: '🎮', text: 'Are video games good for learning?', tag: 'EDUCATION' },
];

export const countryByName = (name) => COUNTRIES.find((c) => c.name === name);
export const isCountry = (name) => COUNTRIES.some((c) => c.name === name);
