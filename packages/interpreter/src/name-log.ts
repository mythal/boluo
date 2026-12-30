export type StateNamePlace =
  /** Changed by `.st`, which creates the state if there is none. */
  | 'Update'
  /** Listed after `.st show` or `.st del`. */
  | 'Existing'
  /** Used for its value. */
  | 'Value';

export interface LoggedName {
  place: StateNamePlace;
  restLengthAtStart: number;
  restLengthAtEnd: number;
  canBePreset: boolean;
}

/** Every place where a parser read the name of a state, even if it backtracked later. */
export type NameLog = LoggedName[];
