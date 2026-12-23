import { normalizeTitle } from "@/lib/sources/normalize";

// Fixture-mode embeddings: deterministic, unit-length vectors built from the text alone (no
// network, no model). Feature hashing of the normalized text's words and in-word character
// trigrams into `dimensions` buckets with a hashed ±1 sign, so equal texts → similarity 1,
// reworded near-duplicates (shared words and stems) → high, unrelated texts → near 0. Good enough
// to exercise the dedupe path; real thresholds are tuned on live vectors (spec 004 slice 8).

// Function words carry no topic; without them unrelated texts share most of their features.
const STOPWORDS = new Set(
  (
    "a an the and or but if of to in on at by for with from as into about over after before up down out " +
    "is are was were be been being am do does did have has had i you he she it we they me my your our their " +
    "this that these those what which who how why when where there here not no so than too very can will " +
    "just may might more most some any all one new s t" +
    " і й та а але в у на з із до від для по що як це не ми ви він вона вони"
  ).split(" "),
);

const WORD_WEIGHT = 1;
const TRIGRAM_WEIGHT = 0.5;

// FNV-1a with a seed: stable across runs and platforms.
const hash = (value: string, seed: number): number => {
  let h = (0x811c9dc5 ^ seed) >>> 0;
  for (let index = 0; index < value.length; index += 1) {
    h ^= value.charCodeAt(index);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
};

const features = (text: string): Array<[string, number]> => {
  const words = normalizeTitle(text)
    .split(" ")
    .filter((word) => word !== "" && !STOPWORDS.has(word));
  return words.flatMap((word): Array<[string, number]> => {
    const padded = ` ${word} `;
    const trigrams: Array<[string, number]> = [];
    for (let index = 0; index + 3 <= padded.length; index += 1) {
      trigrams.push([`c:${padded.slice(index, index + 3)}`, TRIGRAM_WEIGHT]);
    }
    return [[`w:${word}`, WORD_WEIGHT], ...trigrams];
  });
};

export const fixtureVector = (text: string, dimensions: number): number[] => {
  const vector: number[] = new Array<number>(dimensions).fill(0);
  for (const [feature, weight] of features(text)) {
    const bucket = hash(feature, 0) % dimensions;
    const sign = hash(feature, 0x9e3779b9) & 1 ? 1 : -1;
    vector[bucket] = (vector[bucket] ?? 0) + sign * weight;
  }
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  if (norm === 0) {
    // Text with no letters or digits: a fixed unit vector so the result stays valid.
    vector[0] = 1;
    return vector;
  }
  return vector.map((value) => value / norm);
};
