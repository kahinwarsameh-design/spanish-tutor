import "server-only";
import { z } from "zod";
import { getOpenAI, MODELS } from "@/lib/openai";

// Dedicated grammar check on each learner message, independent of the
// conversation model — so mistake logging can't be "forgotten" mid-chat.

export const grammarCheckSchema = z.object({
  corrections: z
    .array(
      z.object({
        original: z.string(),
        corrected: z.string(),
        note: z.string(),
      })
    )
    .max(10),
});

export type GrammarCorrection = z.infer<typeof grammarCheckSchema>["corrections"][number];

const GRAMMAR_JSON_SCHEMA = {
  name: "grammar_check",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      corrections: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            original: { type: "string" },
            corrected: { type: "string" },
            note: { type: "string" },
          },
          required: ["original", "corrected", "note"],
        },
      },
    },
    required: ["corrections"],
  },
} as const;

const SYSTEM_PROMPT = `You check a beginner Spanish learner's message for REAL errors.

Rules:
- Report spelling errors ("ermana" → "hermana"), wrong words ("uno taco" → "un taco"), broken constructions ("mi hermana no gusta el café" → "a mi hermana no le gusta el café"), missing verbs, and gender/number agreement errors.
- original = the smallest broken fragment exactly as the learner wrote it; corrected = the fixed fragment; note = a VERY short English explanation (max 10 words, e.g. "use 'un' before masculine nouns").
- IGNORE: missing accents alone, missing punctuation, capitalization, English words/sentences (they may speak English on purpose), and stylistic choices that are grammatically fine.
- If the message is fine or is English, return an empty corrections array.
- Max 3 corrections per message — pick the most important.`;

export async function checkGrammar(userText: string): Promise<GrammarCorrection[]> {
  try {
    const openai = getOpenAI();
    const completion = await openai.chat.completions.create({
      model: MODELS.chat,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userText },
      ],
      /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
      response_format: { type: "json_schema", json_schema: GRAMMAR_JSON_SCHEMA as any },
      temperature: 0,
      max_tokens: 400,
    });
    const raw = completion.choices[0]?.message?.content ?? "{}";
    return grammarCheckSchema.parse(JSON.parse(raw)).corrections;
  } catch (err) {
    // Grammar checking must never break the conversation.
    console.error("[grammar]", err instanceof Error ? err.message : err);
    return [];
  }
}
