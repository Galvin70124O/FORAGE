// Realistic API answers for the browser tests and the screenshots.
export const FOOD = { food: "Spinach", quantity: 0.5, unit: "kg", amount: "500 g", days_left: 1, category: "Vegetables", risk_value: null };
export const GLANCE = { spent: 12480, wasted: 70, show_waste: true, list_shown: true, to_buy: 6, last_check: "2026-12-12", notes: [] };

export const HOME_EMPTY = { empty: true, check_due_days: null, use_first: [], glance: null };
export const HOME = {
  empty: false, check_due_days: 9, glance: GLANCE,
  use_first: [
    { ...FOOD, days_left: 0 },
    { food: "Milk", quantity: 1, unit: "L", amount: "1 litre", days_left: 1, category: "Dairy", risk_value: null },
    { food: "Paneer", quantity: 0.25, unit: "kg", amount: "250 g", days_left: 3, category: "Dairy", risk_value: 70 },
    { food: "Bread", quantity: 1, unit: "pack", amount: "1 packet", days_left: 4, category: "Bakery", risk_value: 0 },
    { food: "Rice", quantity: 5, unit: "kg", amount: "5 kg", days_left: null, category: "Grains", risk_value: null },
    { food: "Curd", quantity: 1, unit: "kg", amount: "1 kg", days_left: 6, category: "Dairy", risk_value: null },
  ],
};

// break-ui: the worst realistic values for every field Home shows.
export const HOME_WORST = {
  empty: false, check_due_days: 120,
  glance: { spent: 12676500, wasted: 1250, show_waste: true, list_shown: true, to_buy: 1284, last_check: "2026-02-03", notes: [{ key: "smarter_after", values: { weeks: 1 } }] },
  use_first: [
    { food: "Organic cold-pressed extra virgin coconut oil from Kerala", quantity: 0.5, unit: "L", amount: "about 1 pieces of something unusually long", days_left: -3, category: "Oil", risk_value: 1250 },
    { food: "Supercalifragilisticexpialidociouslongunbrokenfoodname", quantity: 2, unit: "kg", amount: "2 kg", days_left: 0.2, category: "Frozen pizza and other freezer things", risk_value: 0 },
    { food: "Jo", quantity: 1, unit: null, amount: "1 item", days_left: null, category: null, risk_value: null },
    { food: "Ragi", quantity: 1, unit: "kg", amount: "1 kg", days_left: 2, category: "Grains", risk_value: 30 },
    { food: "Tomatoes", quantity: 1, unit: "kg", amount: "1 kg", days_left: 3, category: "Vegetables", risk_value: null },
    { food: "Eggs", quantity: 1, unit: "dozen", amount: "6 eggs", days_left: 5, category: "Eggs", risk_value: null },
    { food: "Curd", quantity: 1, unit: "kg", amount: "1 kg", days_left: 6, category: "Dairy", risk_value: null },
  ],
};

// ---- I bought -------------------------------------------------------------------------------------------------
export const BOUGHT = {
  tiles: ["Milk", "Paneer", "Bread", "Eggs", "Rice", "Onion", "Tomato", "Banana", "Curd"], names: ["Quinoa", "Ragi"],
  categories: { Milk: "Dairy", Paneer: "Dairy", Bread: "Bakery", Eggs: "Eggs", Rice: "Grains", Onion: "Vegetables", Tomato: "Vegetables", Banana: "Fruits", Curd: "Dairy" },
  repeat_last: { food: "Paneer", amount: "250 g" },
  repeat_week: [{ food: "Milk", amount: "1 litre" }, { food: "Paneer", amount: "250 g" }, { food: "Bread", amount: "1 loaf" }],
  recent: [
    { id: 3, date: "2026-12-12", food: "Paneer", amount: "250 g", price: 80 },
    { id: 2, date: "2026-12-10", food: "Milk", amount: "1 litre", price: 62 },
    { id: 1, date: "2026-12-01", food: "Bread", amount: "1 loaf", price: null },
  ],
};
export const BOUGHT_NEW = { tiles: ["Milk", "Bread", "Eggs", "Rice", "Onion", "Tomato", "Potato", "Banana", "Curd"], names: [], repeat_last: null, repeat_week: [], recent: [] };
export const MILK_CHOICE = {
  food: "Milk", known: true, unit: "L", category: "Dairy", shelf_life_days: 4, last_price: 60, default_value: 1,
  presets: [{ label: "½ litre", value: 0.5 }, { label: "1 litre", value: 1 }, { label: "2 litres", value: 2 }, { label: "5 litres", value: 5 }],
};
export const BREAD_CHOICE = { ...MILK_CHOICE, food: "Bread", unit: "loaf", category: "Bakery", shelf_life_days: 5, last_price: 45, default_value: 1,
  presets: [{ label: "1 loaf", value: 1 }, { label: "2 loaves", value: 2 }] };
export const NEW_CHOICE = { food: "Quinoa", known: false, unit: "kg", category: "Other", shelf_life_days: 7, last_price: null, default_value: null,
  presets: [{ label: "250 g", value: 0.25 }, { label: "½ kg", value: 0.5 }, { label: "1 kg", value: 1 }, { label: "2 kg", value: 2 }, { label: "5 kg", value: 5 }] };

// break-ui: the longest names the API accepts (120 characters), a price of ₹1,00,00,000, labels that wrap.
const LONG = "Organic cold-pressed extra virgin coconut oil from a small family farm in Kerala";
export const BOUGHT_WORST = {
  tiles: [LONG, "Supercalifragilisticexpialidociouslongunbrokenfoodname", "Jo", "Tomatoes", "Curd", "Ragi", "Eggs", "Milk", "Paneer"],
  names: Array.from({ length: 200 }, (_, i) => `Food number ${i + 1}`),
  repeat_last: { food: LONG, amount: "about 1 pieces of something unusually long" },
  repeat_week: Array.from({ length: 12 }, (_, i) => ({ food: i === 0 ? LONG : `Food ${i}`, amount: "1 litre" })),
  recent: [
    { id: 3, date: "2026-02-03", food: LONG, amount: "about 1 pieces of something unusually long", price: 12676500 },
    { id: 2, date: "2026-12-10", food: "Jo", amount: "1 item", price: null },
    { id: 1, date: "2026-12-01", food: "Supercalifragilisticexpialidociouslongunbrokenfoodname", amount: "5 kg", price: 0 },
  ],
};
export const LONG_CHOICE = { ...NEW_CHOICE, food: LONG, presets: [
  { label: "250 g", value: 0.25 }, { label: "½ kg", value: 0.5 }, { label: "1 kg", value: 1 }, { label: "2 kg", value: 2 }, { label: "5 kg", value: 5 }, { label: "10 kg", value: 10 }] };

// ---- Pantry ---------------------------------------------------------------------------------------------------
// after_purchase is a little more than what a check could have left (available), as after a purchase in the real app
export const stock = (food: string, category: string | null, unit: string | null, expected: number, text: string, available: number, full: string, days: number | null) =>
  ({ food, category, unit, expected, expected_text: text, available, full_text: full, days_left: days, after_purchase: available * 1.2, last_check: days === null ? null : "2026-12-12" });
export const PANTRY = { empty: false, foods: [
  stock("Milk", "Dairy", "L", 1.5, "1½ L", 2, "2 L", 1), stock("Curd", "Dairy", "kg", 0.5, "500 g", 1, "1 kg", 3),
  stock("Paneer", "Dairy", "kg", 0.25, "250 g", 0.25, "250 g", 5), stock("Rice", "Grains", "kg", 4, "4 kg", 5, "5 kg", null),
  stock("Atta", "Grains", "kg", 0, "0 g", 5, "5 kg", null), stock("Spinach", "Vegetables", "kg", 0.3, "300 g", 0.5, "500 g", 0),
  stock("Onion", "Vegetables", "kg", 2, "2 kg", 3, "3 kg", 21), stock("Bread", "Bakery", "loaf", 1, "1 loaf", 1, "1 loaf", -1),
] };
export const PANTRY_EMPTY = { empty: true, foods: [] };
const LONG_FOOD = "Organic cold-pressed extra virgin coconut oil from a small family farm in Kerala";
export const PANTRY_WORST = { empty: false, foods: [
  stock(LONG_FOOD, "Frozen pizza and other freezer things", "L", 12676.5, "about 1 pieces of something unusually long", 12676.5, "12,676 litres and a bit more", -3),
  stock("Supercalifragilisticexpialidociouslongunbrokenfoodname", null, null, 1, "1 item", 1, "1 item", null),
  stock("Jo", "Dairy", "kg", 0.05, "50 g", 1, "1 kg", 0.4),
  ...Array.from({ length: 30 }, (_, i) => stock(`Food number ${i + 1}`, ["Vegetables", "Fruits", "Grains", "Pulses", "Spices"][i % 5], "kg", 1, "1 kg", 1, "1 kg", i)),
] };

// ---- Shopping -------------------------------------------------------------------------------------------------
export const SHOP = {
  empty: false, shown: true, reliable: false, weeks_to_go: 2, own: [] as { food: string; category: string | null }[],
  items: [
    { food: "Bread", amount: "1 loaf", category: "Bakery" }, { food: "Curd", amount: "1 kg", category: "Dairy" },
    { food: "Milk", amount: "2 litres", category: "Dairy" }, { food: "Onion", amount: "2 kg", category: "Vegetables" },
    { food: "Rice", amount: "5 kg", category: "Grains" }, { food: "Spinach", amount: "500 g", category: "Vegetables" },
  ],
  enough: [{ food: "Atta", category: "Grains" }, { food: "Paneer", category: "Dairy" }],
};
export const SHOP_NOT_YET = { empty: false, shown: false, reliable: false, items: [], enough: [], weeks_to_go: null, own: [] };
export const SHOP_EMPTY = { empty: true, shown: false, reliable: false, items: [], enough: [], weeks_to_go: null, own: [] };
export const OWN = [{ food: "Salt", category: "Spices" }, { food: "Dish soap", category: null }, { food: "Matches", category: null }];
export const SHOP_OWN = { ...SHOP, own: OWN };
export const SHOP_WORST = {
  empty: false, shown: true, reliable: true, weeks_to_go: null,
  own: [ // the longest name the API takes (60), one unbroken word, one letter
    { food: "The big blue bottle of floor cleaner with the lemon smell 5 L", category: null },
    { food: "Dishwasherpowderwithoutasinglespaceinitsnameatallnotevenone", category: null }, { food: "X", category: null },
  ],
  items: [
    { food: "Organic cold-pressed extra virgin coconut oil from a small family farm in Kerala", amount: "about 1 pieces of something unusually long", category: "Oil" },
    { food: "Supercalifragilisticexpialidociouslongunbrokenfoodname", amount: "12,676 litres and a bit more", category: null },
    { food: "Jo", amount: "1 item", category: "Dairy" },
    ...Array.from({ length: 40 }, (_, i) => ({ food: `Food number ${i + 1}`, amount: `${i + 1} kg`, category: "Grains" })),
  ],
  enough: Array.from({ length: 12 }, (_, i) => ({ food: `Enough food ${i + 1}`, category: "Grains" })),
};

/** Shopping's answers: the one request it makes, and the older route I bought still uses. */
export const shopApi = (shopping: object, pantry: object = PANTRY) => ({ "GET /api/shopping": shopping, "GET /api/shopping/all": { shopping, pantry } });

// ---- My data --------------------------------------------------------------------------------------------------
export const DATA_PURCHASES = [
  { id: 3, date: "2026-12-12", food: "Rice", category: "Grains", quantity: 5, unit: "kg", total_price: 300, shelf_life_days: 180 },
  { id: 2, date: "2026-12-10", food: "Milk", category: "Dairy", quantity: 2, unit: "L", total_price: 120, shelf_life_days: 5 },
  { id: 1, date: "2026-12-01", food: "Onion", category: "Vegetables", quantity: 2, unit: "kg", total_price: null, shelf_life_days: 14 },
];
export const DATA_CHECKS = [
  { id: 8, date: "2026-12-14", food: "Milk", category: "Dairy", unit: "L", remaining: 1.5, wasted: 0.5, shelf_life_days: 5 },
  { id: 7, date: "2026-12-07", food: "Rice", category: "Grains", unit: "kg", remaining: 4, wasted: 0, shelf_life_days: 180 },
];
export const FOODS = [
  { id: 1, name: "Milk", category: "Dairy", unit: "L", shelf_life_days: 5 },
  { id: 2, name: "Onion", category: "Vegetables", unit: "kg", shelf_life_days: 14 },
  { id: 3, name: "Rice", category: "Grains", unit: "kg", shelf_life_days: null },
];
export const FOODS_WORST = [
  { id: 1, name: LONG_FOOD, category: "Frozen pizza and other freezer things", unit: "L", shelf_life_days: 3650 },
  { id: 2, name: "Supercalifragilisticexpialidociouslongunbrokenfoodname", category: null, unit: null, shelf_life_days: null },
  { id: 3, name: "Jo", category: "Dairy", unit: "kg", shelf_life_days: 0 },
  ...Array.from({ length: 120 }, (_, i) => ({ id: i + 4, name: `Food number ${i + 1}`, category: "Grains", unit: "kg", shelf_life_days: 1 })),
];
export const DATA_WORST = Array.from({ length: 60 }, (_, i) => ({
  id: i + 1, date: i < 3 ? "2026-12-14" : `2026-11-${String((i % 28) + 1).padStart(2, "0")}`, // the long names are the newest: first on screen
  food: i === 0 ? "Organic cold-pressed extra virgin coconut oil from a small family farm in Kerala" : i === 1 ? "Supercalifragilisticexpialidociouslongunbrokenfoodname" : i === 2 ? "Jo" : `Food number ${i + 1}`,
  category: "Grains", quantity: i === 0 ? 12676.5 : 1 + i, unit: i === 1 ? "pieces of something unusually long" : "kg", total_price: i === 0 ? 9_999_999 : i % 5 === 0 ? null : 10 * i, shelf_life_days: 30,
}));

// ---- Home: one answer with everything --------------------------------------------------------------------------
export const HOME_ALL = { figures: HOME, pantry: PANTRY, shopping: SHOP };
export const HOME_API = { "GET /api/home/all": HOME_ALL };
export const HOME_API_EMPTY = { "GET /api/home/all": { figures: HOME_EMPTY, pantry: PANTRY_EMPTY, shopping: SHOP_EMPTY } };
export const HOME_API_WORST = { "GET /api/home/all": { figures: HOME_WORST, pantry: PANTRY_WORST, shopping: SHOP_WORST } };
