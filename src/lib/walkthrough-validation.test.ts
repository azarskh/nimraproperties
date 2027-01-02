import { describe, expect, it } from "vitest";
import { walkthroughDuration } from "./walkthrough-validation";

function block(...pieces: Uint8Array[]) {
  const joined = new Uint8Array(pieces.reduce((total, piece) => total + piece.length, 0));
  let cursor = 0;
  for (const piece of pieces) {
    joined.set(piece, cursor);
    cursor += piece.length;
  }
  return joined;
}
function ints(...values: number[]) {
  const result = new Uint8Array(values.length * 4);
  const view = new DataView(result.buffer);
  values.forEach((value, i) => view.setUint32(i * 4, value));
  return result;
}
const text = (value: string) => new TextEncoder().encode(value);
const box = (type: string, ...pieces: Uint8Array[]) => {
  const payload = block(...pieces);
  return block(ints(payload.length + 8), text(type), payload);
};
function sampleFile(movieSeconds: number, sampleSeconds: number, kind = "vide", fragment = false) {
  const samples = box("stts", ints(0, 1, sampleSeconds, 1000));
  const track = box(
    "trak",
    box(
      "mdia",
      box("mdhd", ints(0, 0, 0, 1000, movieSeconds * 1000)),
      box("hdlr", ints(0, 0), text(kind)),
      box("minf", box("stbl", samples)),
    ),
  );
  return block(
    box("ftyp", text("isom"), ints(0), text("mp42")),
    box("moov", box("mvhd", ints(0, 0, 0, 1000, movieSeconds * 1000)), track),
    box("mdat", ints(27)),
    ...(fragment ? [box("moof")] : []),
  ).buffer;
}
describe("walkthrough validation", () => {
  it("accepts a structurally valid MP4 sample exactly at 120 seconds", () => {
    expect(walkthroughDuration(sampleFile(120, 120))).toBe(120000);
  });
  it("accepts an MP4 structurally valid above 20 MB, up to the 50 MB cap", () => {
    const sample = new Uint8Array(sampleFile(60, 60));
    const padded = block(sample, box("free", new Uint8Array(24 * 1024 * 1024)));
    expect(walkthroughDuration(padded.buffer)).toBe(60000);
    expect(() => walkthroughDuration(new ArrayBuffer(50 * 1024 * 1024 + 1))).toThrow("50 MB");
  });
  it("checks the actual sample timeline, not just the declared movie duration", () => {
    expect(() => walkthroughDuration(sampleFile(90, 121))).toThrow("two minutes");
  });
  it("rejects corrupt, audio-only and fragmented inputs", () => {
    expect(() => walkthroughDuration(new ArrayBuffer(3))).toThrow("standard MP4");
    expect(() => walkthroughDuration(sampleFile(20, 20, "soun"))).toThrow("standard MP4");
    expect(() => walkthroughDuration(sampleFile(20, 20, "vide", true))).toThrow("standard MP4");
  });
});
