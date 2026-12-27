// Keep enough room for the compose chrome and the pane header when the virtual keyboard is open.
const COMPOSE_AVAILABLE_MAX_HEIGHT = 'calc(var(--view-height, 100dvh) - 8rem)';

const COMPOSE_LARGE_BUTTON_ROW_HEIGHT = '2.5rem';

export const COMPOSE_LARGE_TEXT_HEIGHT = `clamp(3rem, ${COMPOSE_AVAILABLE_MAX_HEIGHT} - ${COMPOSE_LARGE_BUTTON_ROW_HEIGHT}, 40vh - ${COMPOSE_LARGE_BUTTON_ROW_HEIGHT})`;
export const COMPOSE_LARGE_HEIGHT = `calc(${COMPOSE_LARGE_TEXT_HEIGHT} + ${COMPOSE_LARGE_BUTTON_ROW_HEIGHT})`;
export const COMPOSE_AUTO_MAX_HEIGHT = `clamp(3rem, ${COMPOSE_AVAILABLE_MAX_HEIGHT}, 12rem)`;
