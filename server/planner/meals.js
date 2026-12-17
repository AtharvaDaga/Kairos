// Meal library and picker. Items are tagged so the planner can match them to
// how heavy a day is:  standard | packed (carry it) | quick (<= 20 min) | nocook | batch (from a prep day)
// diets: b = balanced (everything), v = vegetarian, g = vegan.  has = things people avoid.

const M = (name, slot, tag, diets, has = [], ing = []) => ({ name, slot, tag, diets, has, ing });
const ALL = ['b', 'v', 'g'];
const BV = ['b', 'v'];

export const MEALS = [
  // breakfast
  M('Oats, banana and eggs', 'breakfast', 'standard', BV, ['eggs'], ['oats', 'bananas', 'eggs']),
  M('Greek yogurt, berries and nuts', 'breakfast', 'standard', BV, ['dairy', 'nuts'], ['greek yogurt', 'berries', 'nuts']),
  M('Overnight oats with peanut butter', 'breakfast', 'standard', ALL, ['nuts'], ['oats', 'peanut butter', 'oat milk']),
  M('Protein pancakes', 'breakfast', 'standard', BV, ['eggs', 'dairy', 'gluten'], ['oats', 'eggs', 'bananas']),
  M('Veg omelette', 'breakfast', 'standard', BV, ['eggs'], ['eggs', 'peppers', 'spinach']),
  M('Tofu scramble on toast', 'breakfast', 'standard', ['g'], ['soy', 'gluten'], ['tofu', 'bread', 'spinach']),
  M('Chia pudding with fruit', 'breakfast', 'standard', ALL, [], ['chia seeds', 'coconut milk', 'berries']),
  M('Poha with peanuts', 'breakfast', 'standard', ALL, ['nuts'], ['poha', 'peanuts', 'onions']),
  M('Eggs on toast', 'breakfast', 'quick', BV, ['eggs', 'gluten'], ['eggs', 'bread']),
  M('Smoothie and toast', 'breakfast', 'quick', ALL, ['gluten'], ['bananas', 'spinach', 'oat milk', 'bread']),
  M('Peanut butter banana toast', 'breakfast', 'quick', ALL, ['nuts', 'gluten'], ['bread', 'peanut butter', 'bananas']),
  M('Muesli with milk and fruit', 'breakfast', 'quick', BV, ['dairy', 'gluten', 'nuts'], ['muesli', 'milk', 'bananas']),
  M('Soy yogurt, fruit and seeds', 'breakfast', 'quick', ['g'], ['soy'], ['soy yogurt', 'berries', 'chia seeds']),
  // lunch
  M('Packed: chicken rice bowl', 'lunch', 'packed', ['b'], ['meat'], ['chicken', 'rice', 'peppers']),
  M('Packed: paneer wrap and fruit', 'lunch', 'packed', BV, ['dairy', 'gluten'], ['paneer', 'wraps', 'peppers']),
  M('Packed: chickpea salad wrap', 'lunch', 'packed', ALL, ['gluten'], ['chickpeas', 'wraps', 'spinach']),
  M('Packed: tuna pasta salad', 'lunch', 'packed', ['b'], ['fish', 'gluten'], ['tuna', 'pasta', 'peppers']),
  M('Packed: tofu and veg rice box', 'lunch', 'packed', ['g', 'v', 'b'], ['soy'], ['tofu', 'rice', 'peppers']),
  M('Packed: dal and rice flask', 'lunch', 'packed', ALL, [], ['lentils', 'rice', 'onions']),
  M('Lentils, rice and salad', 'lunch', 'standard', ALL, [], ['lentils', 'rice', 'spinach']),
  M('Grilled chicken salad', 'lunch', 'standard', ['b'], ['meat'], ['chicken', 'spinach', 'peppers']),
  M('Veg soup and toast', 'lunch', 'standard', ALL, ['gluten'], ['mixed veg', 'bread', 'lentils']),
  M('Chickpea curry and rice', 'lunch', 'standard', ALL, [], ['chickpeas', 'rice', 'onions']),
  M('Egg fried rice', 'lunch', 'standard', BV, ['eggs'], ['eggs', 'rice', 'peppers']),
  M('Leftovers from last night', 'lunch', 'quick', ALL, [], []),
  // dinner
  M('Chicken and veg stir-fry', 'dinner', 'quick', ['b'], ['meat', 'soy'], ['chicken', 'peppers', 'rice']),
  M('Paneer bhurji and roti', 'dinner', 'quick', BV, ['dairy', 'gluten'], ['paneer', 'onions', 'roti']),
  M('Tofu and noodle stir-fry', 'dinner', 'quick', ALL, ['soy', 'gluten'], ['tofu', 'noodles', 'peppers']),
  M('Veg omelette and toast', 'dinner', 'quick', BV, ['eggs', 'gluten'], ['eggs', 'bread', 'spinach']),
  M('Pasta with veg and beans', 'dinner', 'quick', ALL, ['gluten'], ['pasta', 'beans', 'spinach']),
  M('Big chickpea salad bowl', 'dinner', 'nocook', ALL, [], ['chickpeas', 'spinach', 'peppers']),
  M('Chicken salad bowl', 'dinner', 'nocook', ['b'], ['meat'], ['chicken', 'spinach', 'peppers']),
  M('Hummus plate and wrap', 'dinner', 'nocook', ALL, ['gluten'], ['hummus', 'wraps', 'peppers']),
  M('Sheet-pan chicken and veg', 'dinner', 'standard', ['b'], ['meat'], ['chicken', 'mixed veg']),
  M('Dal, rice and sabzi', 'dinner', 'standard', ALL, [], ['lentils', 'rice', 'mixed veg']),
  M('Baked salmon, rice and greens', 'dinner', 'standard', ['b'], ['fish'], ['salmon', 'rice', 'spinach']),
  M('Veg and bean chili', 'dinner', 'standard', ALL, [], ['beans', 'peppers', 'rice']),
  M('Tofu curry and rice', 'dinner', 'standard', ALL, ['soy'], ['tofu', 'rice', 'onions']),
  M('Paneer tikka and salad', 'dinner', 'standard', BV, ['dairy'], ['paneer', 'spinach', 'peppers']),
  M('Chicken curry from prep', 'dinner', 'batch', ['b'], ['meat'], ['chicken', 'rice']),
  M('Chana masala from prep', 'dinner', 'batch', ALL, [], ['chickpeas', 'rice']),
  M('Lentil bolognese from prep', 'dinner', 'batch', ALL, ['gluten'], ['lentils', 'pasta']),
  M('Veg pasta bake from prep', 'dinner', 'batch', BV, ['dairy', 'gluten'], ['pasta', 'mixed veg']),
  // snacks
  M('Fruit and nuts', 'snack', 'standard', ALL, ['nuts'], ['bananas', 'nuts']),
  M('Apple and peanut butter', 'snack', 'standard', ALL, ['nuts'], ['apples', 'peanut butter']),
  M('Fruit', 'snack', 'standard', ALL, [], ['bananas']),
  M('Hummus and veg sticks', 'snack', 'standard', ALL, [], ['hummus', 'peppers']),
  M('Roasted chickpeas', 'snack', 'standard', ALL, [], ['chickpeas']),
  M('Yogurt and berries', 'snack', 'standard', BV, ['dairy'], ['greek yogurt', 'berries']),
];

const STYLE_KEY = { balanced: 'b', vegetarian: 'v', vegan: 'g' };

/** Creates a picker that rotates through matching meals so they do not repeat back to back. */
export function mealPicker(diet = {}) {
  const style = STYLE_KEY[diet.style] || 'b';
  const avoid = new Set(diet.avoid || []);
  // Eating meat is only allowed on the balanced style; others skip the 'meat' tag automatically.
  const used = new Map();
  return function pick(slot, tag, seed = 0) {
    const pool = MEALS.filter((m) => m.slot === slot && m.tag === tag && m.diets.includes(style) && !m.has.some((h) => avoid.has(h)));
    if (!pool.length) {
      const alt = MEALS.filter((m) => m.slot === slot && m.diets.includes(style) && !m.has.some((h) => avoid.has(h)) && (tag === 'nocook' ? m.tag === 'quick' : true));
      if (!alt.length) return { name: slot === 'snack' ? 'Fruit' : 'Simple plate: protein, vegetables and rice or bread', tag, ing: [] };
      const m = alt[(seed + (used.get(slot + 'alt') || 0)) % alt.length];
      used.set(slot + 'alt', (used.get(slot + 'alt') || 0) + 1);
      return { name: m.name, tag: m.tag === tag ? tag : m.tag, ing: m.ing };
    }
    const k = slot + tag;
    const i = ((used.get(k) || 0) + seed) % pool.length;
    used.set(k, (used.get(k) || 0) + 1);
    return { name: pool[i].name, tag, ing: pool[i].ing };
  };
}

export function shakeName(diet = {}, workout = '') {
  const vegan = diet.style === 'vegan';
  const base = diet.highProtein === false ? 'Banana and yogurt' : vegan ? 'Plant protein shake' : 'Protein shake';
  return `${base} after ${workout}`;
}

/** Another meal of the same kind (used by the "swap" button). */
export function swapMeal(diet = {}, meal, slot) {
  const style = STYLE_KEY[diet.style] || 'b';
  const avoid = new Set(diet.avoid || []);
  const pool = MEALS.filter((m) => m.slot === slot && m.tag === meal.tag && m.diets.includes(style) && !m.has.some((h) => avoid.has(h)));
  if (pool.length < 2) return meal;
  const i = pool.findIndex((m) => m.name === meal.name);
  const next = pool[(i + 1) % pool.length];
  return { name: next.name, tag: next.tag, ing: next.ing };
}

export function shoppingFrom(days) {
  const count = new Map();
  for (const d of days) for (const m of Object.values(d.meals)) for (const i of m.ing || []) count.set(i, (count.get(i) || 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 14).map(([name, n]) => ({ name, count: n }));
}
