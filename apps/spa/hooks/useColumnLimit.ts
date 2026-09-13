import { useBreakpoint } from '../breakpoint';

export const useColumnLimit = () => {
  const breakpoint = useBreakpoint();
  if (breakpoint === 'xs' || breakpoint === 'sm') {
    return 1;
  } else {
    return 10;
  }
};
