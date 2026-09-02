/**
 * Voice journal state and operations — hand-written.
 *
 * Pure data structures for recording, transcribing, saving, appending, and editing.
 * State is in-memory only (deliberately, for this POC).
 * Segments are immutable; edits create new revision entries.
 */

import type { Transcript } from "./transcription";

export interface JournalSegment {
  id: string;
  text: string;
  timestamp: string;
  type: "original" | "appended" | "edited";
  originalTranscript?: string; // for edited segments, the previous version
}

export interface SavedJournalEntry {
  id: string;
  createdAt: string;
  segments: JournalSegment[];
}

export interface VoiceJournalState {
  entry: SavedJournalEntry | null;
  replyText: string;
  isSpeaking: boolean;
}

const MOCK_SEGMENTS = [
  "I noticed I was worried about tomorrow.",
  "The worry felt stronger than the evidence.",
  "I need to sleep first and see how it looks in the morning.",
];

/**
 * Generate a deterministic mock transcript — same on every call during this session.
 * Labeled explicitly as demo/sample, not a real transcription of voice.
 */
export function generateMockTranscript(durationMs: number): JournalSegment[] {
  // Always return the same segments so the flow is demonstrable
  return MOCK_SEGMENTS.map((text, idx) => ({
    id: `segment-${idx}-${Date.now()}`,
    text,
    timestamp: new Date().toISOString(),
    type: "original",
  }));
}

/**
 * Adapt a real `Transcript` (from the local Whisper engine) into the journal's
 * own segment shape. The two type families are kept separate on purpose —
 * `TranscriptSegment` is the transcription seam's concern, `JournalSegment` is
 * the editor's — and this is the single crossing point.
 *
 * Whisper's blank / silence rows are already dropped upstream in
 * `parseWhisperJson`; this only maps fields. An empty transcript yields an
 * empty array, and the caller decides what to tell the user (never a fake
 * "" segment pretending to be speech).
 */
export function journalSegmentsFromTranscript(
  transcript: Transcript,
): JournalSegment[] {
  return transcript.segments.map((seg, idx) => ({
    id: `segment-${idx}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    text: seg.text.trim(),
    timestamp: transcript.createdAt,
    type: "original" as const,
  }));
}

/**
 * Create a saved journal entry from a transcript.
 * Do not modify the original segments.
 */
export function createSavedEntry(
  segments: JournalSegment[]
): SavedJournalEntry {
  return {
    id: `entry-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    createdAt: new Date().toISOString(),
    segments: [...segments], // shallow copy to preserve immutability
  };
}

/**
 * Append a note to an existing entry.
 * Returns a new entry with the note as a separate segment, never silently merges.
 */
export function appendNote(
  entry: SavedJournalEntry,
  noteText: string
): SavedJournalEntry | null {
  if (!noteText.trim()) {
    return null; // empty append is rejected
  }

  const newSegment: JournalSegment = {
    id: `segment-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    text: noteText.trim(),
    timestamp: new Date().toISOString(),
    type: "appended",
  };

  return {
    ...entry,
    segments: [...entry.segments, newSegment],
  };
}

/**
 * Edit a single segment within an entry.
 * Preserves a copy of the original text and marks the segment as edited.
 * Returns null if the new text is empty.
 */
export function editSegment(
  entry: SavedJournalEntry,
  segmentId: string,
  newText: string
): SavedJournalEntry | null {
  if (!newText.trim()) {
    return null; // empty edit is rejected
  }

  const foundIdx = entry.segments.findIndex((s) => s.id === segmentId);
  if (foundIdx === -1) {
    return null; // segment not found
  }

  const editedSegment: JournalSegment = {
    ...entry.segments[foundIdx],
    text: newText.trim(),
    type: "edited",
    originalTranscript:
      entry.segments[foundIdx].originalTranscript ||
      entry.segments[foundIdx].text, // preserve the original source
  };

  const newSegments = [...entry.segments];
  newSegments[foundIdx] = editedSegment;

  return {
    ...entry,
    segments: newSegments,
  };
}

/**
 * Format a segment for display, with visual indicator if it was edited.
 */
export function formatSegmentForDisplay(segment: JournalSegment): string {
  const base = segment.text;
  if (segment.type === "edited" && segment.originalTranscript) {
    return `${base}\n(edited from: "${segment.originalTranscript}")`;
  }
  return base;
}

/**
 * Join all segments into a single text block, with separators for appended/edited segments.
 * Used for display and for the speak-aloud reply.
 */
export function journalEntryAsText(entry: SavedJournalEntry): string {
  return entry.segments
    .map((seg) => {
      if (seg.type === "appended") {
        return `\n[Added: ${new Date(seg.timestamp).toLocaleTimeString()}]\n${seg.text}`;
      }
      return seg.text;
    })
    .join("\n\n");
}
