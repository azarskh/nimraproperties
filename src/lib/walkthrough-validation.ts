export const walkthroughMaxBytes = 50 * 1024 * 1024;
export const walkthroughMaxMs = 120_000;

type Box = { type: string; start: number; end: number };

export function walkthroughDuration(bytes: ArrayBuffer): number {
  if (bytes.byteLength === 0 || bytes.byteLength > walkthroughMaxBytes)
    throw Error("Choose an MP4 file up to 50 MB.");
  const view = new DataView(bytes);
  const text = (offset: number) => String.fromCharCode(...new Uint8Array(bytes, offset, 4));
  const invalid = () => Error("Choose a standard MP4 video with a readable playback duration.");

  function boxes(start: number, end: number) {
    const result: Box[] = [];
    while (start < end) {
      if (end - start < 8 || result.length > 50000) throw invalid();
      const short = view.getUint32(start);
      const type = text(start + 4);
      const header = short === 1 ? 16 : 8;
      if (end - start < header) throw invalid();
      const size = short === 1 ? Number(view.getBigUint64(start + 8)) : short || end - start;
      if (!Number.isSafeInteger(size) || size < header || size > end - start) throw invalid();
      result.push({ type, start: start + header, end: start + size });
      start += size;
    }
    return result;
  }

  function child(parent: Box, type: string) {
    const result = boxes(parent.start, parent.end).find((box) => box.type === type);
    if (!result) throw invalid();
    return result;
  }

  function clock(box: Box) {
    if (box.end - box.start < 20) throw invalid();
    const version = view.getUint8(box.start);
    if (version !== 0 && version !== 1) throw invalid();
    if (version === 1 && box.end - box.start < 32) throw invalid();
    const unitOffset = box.start + (version === 1 ? 20 : 12);
    const ticksPerSecond = view.getUint32(unitOffset);
    if (!ticksPerSecond) throw invalid();
    const ticks =
      version === 1 ? view.getBigUint64(unitOffset + 4) : BigInt(view.getUint32(unitOffset + 4));
    return { ticksPerSecond, ticks };
  }

  function measuredMs(ticks: bigint, ticksPerSecond: number) {
    return (ticks * 1000n + BigInt(ticksPerSecond - 1)) / BigInt(ticksPerSecond);
  }

  const top = boxes(0, bytes.byteLength);
  const type = top.find((box) => box.type === "ftyp");
  const movie = top.find((box) => box.type === "moov");
  if (
    !type ||
    type.end - type.start < 8 ||
    text(type.start) === "qt  " ||
    !movie ||
    !top.some((box) => box.type === "mdat" && box.end > box.start) ||
    top.some((box) => box.type === "moof") ||
    boxes(movie.start, movie.end).some((box) => box.type === "mvex")
  )
    throw invalid();

  const movieClock = clock(child(movie, "mvhd"));
  let durationMs = measuredMs(movieClock.ticks, movieClock.ticksPerSecond);
  let video = false;
  const tracks = boxes(movie.start, movie.end).filter((box) => box.type === "trak");
  for (const track of tracks) {
    const media = child(track, "mdia");
    const handler = child(media, "hdlr");
    if (handler.end - handler.start < 12) throw invalid();
    const kind = text(handler.start + 8);
    if (kind !== "vide" && kind !== "soun") continue;
    const trackClock = clock(child(media, "mdhd"));
    const samples = child(child(child(media, "minf"), "stbl"), "stts");
    if (samples.end - samples.start < 8) throw invalid();
    const count = view.getUint32(samples.start + 4);
    if (!count || count > 1_000_000 || count * 8 > samples.end - samples.start - 8) throw invalid();
    let trackTicks = 0n;
    for (let entry = 0; entry < count; entry++) {
      const offset = samples.start + 8 + entry * 8;
      trackTicks += BigInt(view.getUint32(offset)) * BigInt(view.getUint32(offset + 4));
    }
    if (!trackTicks) throw invalid();
    if (kind === "vide") video = true;
    for (const ticks of [trackClock.ticks, trackTicks]) {
      const ms = measuredMs(ticks, trackClock.ticksPerSecond);
      if (ms > durationMs) durationMs = ms;
    }
  }
  if (!video || !durationMs) throw invalid();
  if (durationMs > BigInt(walkthroughMaxMs))
    throw Error("The walkthrough must be two minutes or shorter.");
  return Number(durationMs);
}
