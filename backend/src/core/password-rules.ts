// The five Password rules, checked against server-side word lists.

import colorWords from "./words/creative-colors.json";
import riddles from "./words/riddles.json";
import zodiacWords from "./words/zodiac-signs.json";

/** One boolean per Password rule, in display order. */
export type RuleResults = Readonly<{
  color: boolean;
  zodiac: boolean;
  riddle: boolean;
  digit: boolean;
  special: boolean;
}>;

/** A Riddle and the answers a password may hold. */
export type Riddle = Readonly<{ id: string; text: string; answers: readonly string[] }>;

const DIGIT = /\p{Nd}/u;
const SPECIAL = /[^A-Za-z0-9]/;

const lowered = (words: readonly string[]): string[] => words.map((word) => word.toLowerCase());
const colors = lowered(colorWords);
const zodiacSigns = lowered(zodiacWords);

const holdsAny = (text: string, words: readonly string[]): boolean =>
  words.some((word) => text.includes(word));

/** The Riddle a roll from 0 up to 1 picks. */
export function riddleAt(roll: number): Riddle {
  const riddle = riddles[Math.floor(roll * riddles.length)];
  if (riddle === undefined) {
    throw new Error(`roll ${roll} picks no riddle; expected 0 up to 1`);
  }
  return riddle;
}

/** Each Password rule mapped to whether the password meets it. */
export function checkPassword(password: string, riddleId: string): RuleResults {
  const text = password.toLowerCase();
  const answers = riddles.find((riddle) => riddle.id === riddleId)?.answers ?? [];
  return {
    color: holdsAny(text, colors),
    zodiac: holdsAny(text, zodiacSigns),
    riddle: holdsAny(text, lowered(answers)),
    digit: DIGIT.test(password),
    special: SPECIAL.test(password),
  };
}

/** True when the password meets every Password rule. */
export function allRulesPass(results: RuleResults): boolean {
  return Object.values(results).every(Boolean);
}
