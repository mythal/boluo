import { useLoadWhisperMembers } from '../../hooks/useLoadWhisperMembers';

/** Whisper completion and the check for unknown targets both need the members. */
export const WhisperMembersLoader = () => {
  useLoadWhisperMembers();
  return null;
};
