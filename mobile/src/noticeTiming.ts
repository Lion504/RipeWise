// How long a success notice stays before it goes away on its own.
export const NOTICE_SECONDS = 3;
// A screen reader needs longer to read it out.
export const NOTICE_SECONDS_SCREEN_READER = 6;
export const NOTICE_FADE_MS = 200;

export function noticeDelayMs(screenReaderOn: boolean): number {
  return (
    (screenReaderOn ? NOTICE_SECONDS_SCREEN_READER : NOTICE_SECONDS) * 1000
  );
}
