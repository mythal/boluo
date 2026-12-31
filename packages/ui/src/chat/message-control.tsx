export const MESSAGE_CONTROLS_SELECTOR =
  '.MessageToolbar, .MessageHandleBox, .MessageTime, .TextMarker';

/** The toolbar overlaps the time of its message. Unlike `invisible`, this keeps the time for screen readers. */
export const TIME_UNDER_TOOLBAR_STYLE = 'group-has-[.MessageToolbar]/msg:opacity-0';
