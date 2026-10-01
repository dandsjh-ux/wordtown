// Word Chase - vocabulary categories (Year 5/6 level).
// Words are chosen so that no word fits more than one category; distractors for a
// round are drawn from the OTHER categories.

export const CATEGORIES = [
  { name: 'Action Verbs', emoji: '🏃', hint: 'Doing words – things you can do', words: [
    'sprint', 'whisper', 'clamber', 'gallop', 'stumble', 'juggle', 'scramble', 'wander', 'plunge', 'launch',
    'bounce', 'squeeze', 'stretch', 'wriggle', 'shiver', 'tiptoe', 'hurl', 'dodge', 'glide', 'scurry',
    'gather', 'explore', 'construct', 'investigate', 'celebrate', 'leap', 'crawl', 'swing', 'tumble', 'wobble'] },
  { name: 'Sports', emoji: '⚽', hint: 'Games and sports people play', words: [
    'netball', 'lawn bowls', 'hockey', 'soccer', 'tennis', 'badminton', 'rugby', 'volleyball', 'basketball', 'baseball',
    'golf', 'archery', 'lacrosse', 'karate', 'judo', 'softball', 'gymnastics', 'athletics', 'triathlon', 'marathon',
    'taekwondo', 'handball', 'dodgeball', 'croquet', 'snooker', 'polo', 'tee-ball', 'futsal', 'water polo', 'table tennis'] },
  { name: 'Feelings', emoji: '😊', hint: 'Words that describe emotions', words: [
    'anxious', 'delighted', 'furious', 'curious', 'nervous', 'grateful', 'jealous', 'lonely', 'confident', 'frustrated',
    'cheerful', 'embarrassed', 'terrified', 'relieved', 'proud', 'miserable', 'excited', 'disappointed', 'ashamed', 'bored',
    'puzzled', 'hopeful', 'overjoyed', 'sympathetic', 'grumpy', 'thrilled', 'worried', 'calm', 'envious', 'amazed'] },
  { name: 'Weather', emoji: '⛈️', hint: 'Things you might see in a weather report', words: [
    'thunder', 'blizzard', 'humidity', 'hailstorm', 'cyclone', 'fog', 'rainbow', 'sleet', 'forecast', 'drought',
    'tornado', 'lightning', 'monsoon', 'frost', 'heatwave', 'overcast', 'gale', 'mist', 'downpour', 'temperature',
    'hurricane', 'sunshine', 'humid', 'snowfall', 'thunderstorm', 'raindrop', 'snowflake', 'cloudy', 'windy', 'climate'] },
  { name: 'Animals', emoji: '🦘', hint: 'Creatures from around the world', words: [
    'platypus', 'kangaroo', 'echidna', 'cheetah', 'octopus', 'penguin', 'chameleon', 'flamingo', 'rhinoceros', 'tortoise',
    'dolphin', 'gorilla', 'koala', 'wombat', 'jellyfish', 'hedgehog', 'porcupine', 'salamander', 'armadillo', 'orangutan',
    'crocodile', 'pelican', 'walrus', 'meerkat', 'giraffe', 'leopard', 'hippopotamus', 'possum', 'emu', 'zebra'] },
  { name: 'Food', emoji: '🍝', hint: 'Things you can eat', words: [
    'lasagne', 'broccoli', 'pineapple', 'sandwich', 'pancake', 'spaghetti', 'avocado', 'omelette', 'yoghurt', 'porridge',
    'pumpkin', 'sushi', 'burrito', 'cucumber', 'apricot', 'muffin', 'noodles', 'capsicum', 'croissant', 'watermelon',
    'dumpling', 'coconut', 'biscuit', 'lettuce', 'casserole', 'pizza', 'carrot', 'cheese', 'banana', 'strawberry'] },
  { name: 'Jobs', emoji: '👩‍🚒', hint: 'Occupations – what people work as', words: [
    'architect', 'firefighter', 'veterinarian', 'plumber', 'scientist', 'journalist', 'pilot', 'librarian', 'electrician', 'carpenter',
    'surgeon', 'chef', 'mechanic', 'dentist', 'farmer', 'photographer', 'lawyer', 'engineer', 'paramedic', 'teacher',
    'baker', 'author', 'gardener', 'pharmacist', 'nurse', 'detective', 'florist', 'zookeeper', 'lifeguard', 'accountant'] },
  { name: 'Space', emoji: '🚀', hint: 'Things found in or about outer space', words: [
    'galaxy', 'asteroid', 'comet', 'nebula', 'planet', 'satellite', 'telescope', 'meteor', 'eclipse', 'gravity',
    'universe', 'constellation', 'crater', 'Jupiter', 'Saturn', 'Mercury', 'spacecraft', 'supernova', 'Neptune', 'Mars',
    'moon', 'star', 'cosmos', 'launchpad', 'Venus', 'Uranus', 'black hole', 'Milky Way', 'spacesuit', 'observatory'] },
  { name: 'Maths Words', emoji: '📐', hint: 'Words you use in maths lessons', words: [
    'fraction', 'decimal', 'perimeter', 'hexagon', 'triangle', 'parallelogram', 'equation', 'percentage', 'diameter', 'radius',
    'angle', 'cylinder', 'pyramid', 'octagon', 'symmetry', 'numerator', 'denominator', 'quotient', 'area', 'volume',
    'sphere', 'rectangle', 'integer', 'average', 'pentagon', 'cube', 'circumference', 'multiple', 'factor', 'prism'] },
  { name: 'Musical Instruments', emoji: '🎺', hint: 'Things you can play music on', words: [
    'violin', 'trumpet', 'clarinet', 'ukulele', 'xylophone', 'tambourine', 'saxophone', 'harmonica', 'cello', 'flute',
    'piano', 'drums', 'harp', 'trombone', 'bagpipes', 'accordion', 'banjo', 'oboe', 'keyboard', 'cymbals',
    'guitar', 'recorder', 'didgeridoo', 'maracas', 'bassoon', 'tuba', 'glockenspiel', 'bongos', 'mandolin', 'castanets'] },
  { name: 'Transport', emoji: '🚁', hint: 'Ways of getting from place to place', words: [
    'helicopter', 'submarine', 'bicycle', 'ambulance', 'tractor', 'scooter', 'ferry', 'tram', 'hovercraft', 'motorcycle',
    'canoe', 'yacht', 'aeroplane', 'steam train', 'bus', 'taxi', 'skateboard', 'limousine', 'caravan', 'truck',
    'kayak', 'sailboat', 'gondola', 'monorail', 'glider', 'jet ski', 'cable car', 'unicycle', 'hot-air balloon', 'airship'] },
  { name: 'Clothing', emoji: '👕', hint: 'Things you can wear', words: [
    'jumper', 'cardigan', 'sandals', 'scarf', 'raincoat', 'overalls', 'trousers', 'beanie', 'sneakers', 'pyjamas',
    'mittens', 'poncho', 'apron', 'tracksuit', 'waistcoat', 'uniform', 'blazer', 'gumboots', 'singlet', 'bonnet',
    'kimono', 'hoodie', 'leggings', 'slippers', 'tuxedo', 'sombrero', 'parka', 'dungarees', 'beret', 'tutu'] },
  { name: 'Landforms', emoji: '🌋', hint: 'Natural features of the land and water', words: [
    'volcano', 'canyon', 'glacier', 'peninsula', 'island', 'desert', 'valley', 'plateau', 'waterfall', 'lagoon',
    'reef', 'cliff', 'estuary', 'rainforest', 'mountain', 'delta', 'swamp', 'meadow', 'savanna', 'tundra',
    'iceberg', 'cave', 'beach', 'river', 'archipelago', 'gorge', 'dune', 'bay', 'oasis', 'hill'] },
  { name: 'Adverbs', emoji: '💨', hint: 'Words that describe HOW something is done', words: [
    'quickly', 'silently', 'carefully', 'eagerly', 'gracefully', 'angrily', 'patiently', 'loudly', 'gently', 'bravely',
    'rarely', 'cheerfully', 'swiftly', 'nervously', 'suddenly', 'politely', 'honestly', 'wildly', 'lazily', 'proudly',
    'softly', 'calmly', 'boldly', 'secretly', 'clumsily', 'happily', 'slowly', 'smoothly', 'fiercely', 'kindly'] },
  { name: 'Human Body', emoji: '🫀', hint: 'Parts of the human body', words: [
    'skeleton', 'lungs', 'kidney', 'heart', 'brain', 'stomach', 'elbow', 'ankle', 'wrist', 'spine',
    'skull', 'muscle', 'tendon', 'liver', 'nostril', 'eyebrow', 'knuckle', 'shoulder', 'rib', 'thumb',
    'tongue', 'intestine', 'femur', 'eyelash', 'kneecap', 'eardrum', 'skin', 'chin', 'heel', 'shin'] },
  { name: 'Countries', emoji: '🌏', hint: 'Countries around the world', words: [
    'Australia', 'Japan', 'Brazil', 'Canada', 'Egypt', 'Kenya', 'India', 'Mexico', 'France', 'Italy',
    'Germany', 'Spain', 'Argentina', 'China', 'Greece', 'Norway', 'Peru', 'Vietnam', 'Fiji', 'Ireland',
    'Indonesia', 'Thailand', 'Sweden', 'Chile', 'Morocco', 'Nigeria', 'Samoa', 'Iceland', 'Portugal', 'Korea'] },
];

export const CATEGORY_NAMES = CATEGORIES.map((c) => c.name);

export function getCategory(name) {
  return CATEGORIES.find((c) => c.name === name);
}

// Every built-in word, tagged with its category, used to pick distractors.
export function distractorPool(excludeCategoryName, excludeWords = []) {
  const ex = new Set(excludeWords.map((w) => w.toLowerCase()));
  const pool = [];
  for (const c of CATEGORIES) {
    if (c.name === excludeCategoryName) continue;
    for (const w of c.words) if (!ex.has(w.toLowerCase())) pool.push(w);
  }
  return pool;
}
