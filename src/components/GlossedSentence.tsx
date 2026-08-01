"use client";

import { useState } from "react";
import { normalizeText } from "@/lib/services/normalization";

// Renders a Spanish sentence where every word is tappable: shows its English
// gloss, and unknown words offer a one-tap "+ card" to add them to the deck.
export function GlossedSentence({
  sentence,
  glosses,
  unknownWords,
  onAddCard,
}: {
  sentence: string;
  glosses: Record<string, string>;
  unknownWords: string[];
  onAddCard?: (spanish: string, english: string) => void;
}) {
  const [openWord, setOpenWord] = useState<number | null>(null);
  const unknown = new Set(unknownWords.map((w) => normalizeText(w)));

  const words = sentence.split(/\s+/);

  return (
    <span className="relative inline">
      {words.map((word, i) => {
        const norm = normalizeText(word);
        const gloss = glosses[norm];
        const isUnknown = unknown.has(norm);
        const isOpen = openWord === i;
        return (
          <span key={i} className="relative inline-block">
            <button
              onClick={() => setOpenWord(isOpen ? null : i)}
              className={`cursor-pointer rounded px-0.5 transition-colors hover:bg-accent-soft/60 ${
                isUnknown ? "underline decoration-warn decoration-dotted underline-offset-4" : ""
              }`}
            >
              {word}
            </button>
            {isOpen && gloss ? (
              <span className="absolute bottom-full left-1/2 z-10 mb-1 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs shadow-lg rise-in">
                <span>{gloss}</span>
                {isUnknown && onAddCard ? (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onAddCard(norm, gloss);
                      setOpenWord(null);
                    }}
                    className="rounded bg-accent px-1.5 py-0.5 font-medium text-accent-fg cursor-pointer"
                  >
                    + card
                  </button>
                ) : null}
              </span>
            ) : null}
            {i < words.length - 1 ? " " : ""}
          </span>
        );
      })}
    </span>
  );
}
