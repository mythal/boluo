export interface Rng {
  nextInt: (minInclusive: number, maxInclusive: number) => number;
}
