import { maxEnvelopeBytes } from "./limits.ts";

export const bytesPerSegment = 3;

const vocabulary = {
  opener: [
    "Absolutely", "Of course", "Certainly", "Yes, absolutely",
    "That makes sense", "I appreciate the question", "I'm glad you asked", "There's a lot to like here",
    "This is worth thinking through", "This is worth unpacking", "It's good to pause here", "It's worth taking a closer look",
    "I'm glad you raised this", "This is a good place to start", "It's a fair thing to ask", "I can see why this matters",
  ],
  adverb: [
    "genuinely", "really", "especially", "particularly",
    "quite", "remarkably", "notably", "surprisingly",
    "certainly", "clearly", "unusually", "exceptionally",
    "distinctly", "appreciably", "undeniably", "refreshingly",
  ],
  praise: [
    "thoughtful", "considered", "welcome", "helpful",
    "insightful", "constructive", "worthwhile", "careful",
    "valuable", "productive", "meaningful", "useful",
    "perceptive", "reasonable", "fair", "sensible",
  ],
  subject: [
    "question", "point", "thought", "observation",
    "distinction", "perspective", "consideration", "concern",
    "idea", "suggestion", "starting point", "line of thinking",
    "remark", "way of looking at it", "contribution", "framing",
  ],
  attention: [
    "come back to", "stay with", "think about", "consider",
    "revisit", "reflect on", "reexamine", "remember",
    "give some thought to", "spend some time with", "keep considering", "look at more closely",
    "give a little more attention to", "continue thinking about", "take a moment with", "pause on",
  ],
  manner: [
    "on its own terms", "for a moment", "in a little more detail", "as part of the bigger picture",
    "with that in mind", "as we go", "in this context", "from here",
    "at this point", "for a little longer", "before moving on", "with some care",
    "once more", "with a little patience", "in a broader sense", "in its own right",
  ],
  transition: [
    "In other words", "Put another way", "To put it differently", "What I mean is",
    "To say a bit more", "The way I'd put it is", "With that in mind", "To expand on that",
    "To be a little clearer", "Put more simply", "To come back to that", "Stepping back a little",
    "Looked at another way", "To spell that out", "On that point", "Along the same lines",
  ],
  ending: [
    "Ultimately", "All in all", "Taken together", "At the end of the day",
    "In the end", "On balance", "In closing", "To sum it up",
    "As a final thought", "In short", "Overall", "When you step back",
    "At bottom", "For all of that", "As a reminder", "To bring this together",
  ],
};

const templates = {
  opening: "{opener}. This {subject} is {adverb} {praise}, and it's something we can {attention} {manner}.",
  reflection: "{transition}, it's {adverb} {praise} to take the {subject} seriously and {attention} it {manner}.",
  restatement: "{transition}, what makes this {subject} {adverb} {praise} is that it gives us something to {attention} {manner}.",
  elaboration: "{transition}, we can {attention} this {subject} {manner}, which seems {adverb} {praise} in its own way.",
  closing: "{ending}, this {subject} still seems {adverb} {praise}, and we can {attention} it {manner}.",
};

type TemplateName = keyof typeof templates;
type Slot = keyof typeof vocabulary;
const slotPattern = /\{(\w+)\}/g;

function escapePattern(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function compileTemplate(text: string) {
  const slots: Slot[] = [];
  const parts = text.split(slotPattern);
  const pattern = parts.map((part, index) => {
    if (index % 2 === 0) return escapePattern(part);
    const slot = part as Slot;
    slots.push(slot);
    const choices = vocabulary[slot];
    if (choices.length !== 16 || new Set(choices).size !== 16) {
      throw new Error("Each prose vocabulary must contain 16 distinct phrases.");
    }
    return `(${choices.map(escapePattern).join("|")})`;
  }).join("");
  if (slots.length !== 2 * bytesPerSegment) {
    throw new Error("Each prose template must have six slots.");
  }
  return { slots, pattern };
}

const compiled = Object.fromEntries(
  Object.entries(templates).map(([name, text]) => [name, compileTemplate(text)]),
) as Record<TemplateName, ReturnType<typeof compileTemplate>>;
// Each segment carries three bytes as six choices from 16-phrase vocabularies.
const body = ["reflection", "restatement", "elaboration"] as const;
const segmentsPerParagraph = 3;

export function renderProse(bytes: Uint8Array): string {
  const segments: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += bytesPerSegment) {
    const index = offset / bytesPerSegment;
    const name = index === 0 ? "opening"
      : offset + bytesPerSegment === bytes.length ? "closing"
        : body[(index - 1) % body.length];
    let nibble = 0;
    segments.push(templates[name].replace(slotPattern, (_, slot: Slot) => {
      const byte = bytes[offset + (nibble >>> 1)];
      const choice = nibble++ % 2 === 0 ? byte >>> 4 : byte & 15;
      return vocabulary[slot][choice];
    }));
  }

  const paragraphs: string[] = [];
  for (let index = 0; index < segments.length; index += segmentsPerParagraph) {
    paragraphs.push(segments.slice(index, index + segmentsPerParagraph).join(" "));
  }
  return paragraphs.join("\n\n");
}

const opening = new RegExp(`(?:^|(?<=\\s))${compiled.opening.pattern}(?=\\s|$)`, "g");
const closing = new RegExp(`^ ${compiled.closing.pattern}(?=\\s|$)`);
const bodyPatterns = body.map(name => new RegExp(`^ ${compiled[name].pattern}(?=\\s|$)`));

function readSegment(bytes: number[], name: TemplateName, match: RegExpExecArray) {
  if (bytes.length + bytesPerSegment > maxEnvelopeBytes) {
    throw new Error(`An envelope cannot exceed ${maxEnvelopeBytes} bytes.`);
  }
  const digits = compiled[name].slots.map((slot, index) => vocabulary[slot].indexOf(match[index + 1]));
  for (let index = 0; index < digits.length; index += 2) {
    bytes.push((digits[index] << 4) | digits[index + 1]);
  }
}

export function* findProseBlocks(text: string, minimumBytes: number) {
  const prose = text.split(/\r\n?|\n/)
    .map(line => line.trim().replace(/^(?:>[ \t]*)+/, ""))
    .join(" ").replace(/\s+/g, " ").trim();

  for (const start of prose.matchAll(opening)) {
    let offset = start.index + start[0].length;
    const bytes: number[] = [];
    readSegment(bytes, "opening", start);
    for (let index = 0; ; index++) {
      const remaining = prose.slice(offset);
      const end = closing.exec(remaining);
      if (end) {
        readSegment(bytes, "closing", end);
        if (bytes.length >= minimumBytes) yield Uint8Array.from(bytes);
        break;
      }
      const position = index % body.length;
      const next = bodyPatterns[position].exec(remaining);
      if (!next) break;
      readSegment(bytes, body[position], next);
      offset += next[0].length;
    }
  }
}
