(function attachTimeControls(globalScope) {
  "use strict";

  const MINUTES_PER_DAY = 1440;
  const PLAYBACK_STEPS = Object.freeze([15, 60, 180]);

  function pad(value) {
    return String(value).padStart(2, "0");
  }

  function validDate(value) {
    if (value == null) return null;
    const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
    return Number.isFinite(date.getTime()) ? date : null;
  }

  function parseLocal(dateText, timeText = "00:00", preferredInstant = null) {
    const preferred = toInputValues(preferredInstant);
    if (preferred && preferred.date === dateText && preferred.time === timeText) return validDate(preferredInstant);
    const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateText || ""));
    const timeMatch = /^(\d{2}):(\d{2})$/.exec(String(timeText || "00:00"));
    if (!dateMatch || !timeMatch) return null;
    const [, year, month, day] = dateMatch.map(Number);
    const [, hours, minutes] = timeMatch.map(Number);
    if (month < 1 || month > 12 || day < 1 || day > 31 || hours > 23 || minutes > 59) return null;
    const date = new Date(year, month - 1, day, hours, minutes, 0, 0);
    if (
      date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day ||
      date.getHours() !== hours || date.getMinutes() !== minutes
    ) return null;
    return date;
  }

  function toInputValues(value) {
    const date = validDate(value);
    if (!date) return null;
    return {
      date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
      time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
    };
  }

  function addElapsedMinutes(value, minutes) {
    const date = validDate(value);
    const amount = Number(minutes);
    return date && Number.isFinite(amount) ? new Date(date.getTime() + amount * 60000) : null;
  }

  function addCalendarDays(value, days) {
    const date = validDate(value);
    const amount = Number(days);
    if (!date || !Number.isFinite(amount)) return null;
    date.setDate(date.getDate() + Math.trunc(amount));
    return date;
  }

  function minuteOfDay(value) {
    const date = validDate(value);
    return date ? date.getHours() * 60 + date.getMinutes() : null;
  }

  function atMinuteOfDay(value, minuteValue) {
    const date = validDate(value);
    const minute = Math.max(0, Math.min(MINUTES_PER_DAY - 1, Math.round(Number(minuteValue) || 0)));
    if (!date) return null;
    const localDay = toInputValues(date).date;
    const time = `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`;
    const candidate = addElapsedMinutes(date, minute - minuteOfDay(date));
    return parseLocal(localDay, time, candidate);
  }

  function normalizePlaybackStep(value) {
    const number = Number(value);
    return PLAYBACK_STEPS.includes(number) ? number : 60;
  }

  // Osa vede od poledne do poledne, aby noc zůstala vcelku.
  function minuteFromNoon(value) {
    const minute = minuteOfDay(value);
    return minute === null ? null : (minute + MINUTES_PER_DAY / 2) % MINUTES_PER_DAY;
  }

  function noonBefore(value) {
    const date = validDate(value);
    if (!date) return null;
    if (date.getHours() < 12) date.setDate(date.getDate() - 1);
    date.setHours(12, 0, 0, 0);
    return date;
  }

  function atMinuteFromNoon(value, minuteValue) {
    const date = validDate(value);
    if (!date) return null;
    const minute = Math.max(0, Math.min(MINUTES_PER_DAY - 1, Math.round(Number(minuteValue) || 0)));
    const day = noonBefore(date);
    if (minute >= MINUTES_PER_DAY / 2) day.setDate(day.getDate() + 1);
    const clock = (minute + MINUTES_PER_DAY / 2) % MINUTES_PER_DAY;
    const time = `${pad(Math.floor(clock / 60))}:${pad(clock % 60)}`;
    const candidate = addElapsedMinutes(date, minute - minuteFromNoon(date));
    // Při jarním posunu hodin čas 02:30 neexistuje, pak platí nejbližší skutečný okamžik.
    return parseLocal(toInputValues(day).date, time, candidate) || candidate;
  }

  function windowSegment(startMinuteValue, durationMinutesValue) {
    const start = Math.max(0, Math.min(MINUTES_PER_DAY, Number(startMinuteValue) || 0));
    const duration = Math.max(0, Math.min(MINUTES_PER_DAY - start, Number(durationMinutesValue) || 0));
    return {
      leftPercent: start / MINUTES_PER_DAY * 100,
      widthPercent: duration / MINUTES_PER_DAY * 100,
    };
  }

  const api = Object.freeze({
    MINUTES_PER_DAY,
    PLAYBACK_STEPS,
    addCalendarDays,
    addElapsedMinutes,
    atMinuteFromNoon,
    atMinuteOfDay,
    minuteFromNoon,
    minuteOfDay,
    noonBefore,
    normalizePlaybackStep,
    parseLocal,
    toInputValues,
    windowSegment,
  });

  globalScope.AstroTimeControls = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
