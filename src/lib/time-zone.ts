// Must stay free of "use client": a constant exported from a client module reaches
// Server Components as a client reference (a function), not as its value.

/** Cookie holding the browser's IANA time zone. Written by DatePicker, read by server pages. */
export const TZ_COOKIE = "tz";
