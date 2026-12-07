export const ZODIAC_BASE_YEAR = 2020;

export const ZODIAC_ANIMALS = [
  { key: "rat", zh: "鼠", en: "Rat" },
  { key: "ox", zh: "牛", en: "Ox" },
  { key: "tiger", zh: "虎", en: "Tiger" },
  { key: "rabbit", zh: "兔", en: "Rabbit" },
  { key: "dragon", zh: "龙", en: "Dragon" },
  { key: "snake", zh: "蛇", en: "Snake" },
  { key: "horse", zh: "马", en: "Horse" },
  { key: "goat", zh: "羊", en: "Goat" },
  { key: "monkey", zh: "猴", en: "Monkey" },
  { key: "rooster", zh: "鸡", en: "Rooster" },
  { key: "dog", zh: "狗", en: "Dog" },
  { key: "pig", zh: "猪", en: "Pig" },
] as const;

export type ZodiacAnimal = (typeof ZODIAC_ANIMALS)[number]["key"];

/** Map a Gregorian year to the Chinese zodiac, using 2020 (Rat) as the anchor. */
export function getZodiacForYear(year: number) {
  const offset = (((year - ZODIAC_BASE_YEAR) % 12) + 12) % 12;
  return ZODIAC_ANIMALS[offset]!;
}
