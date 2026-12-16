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
