// Grammar-glue ("filler") vocabulary the tutor may use even when the learner
// hasn't entered the words individually. Castilian Spanish (vosotros included
// from A1 up). Levels are CUMULATIVE: a1 includes absolute_beginner, etc.
//
// These are code-defined DEFAULTS. On first use they are copied into the
// user's filler_words rows, where the learner can inspect, disable or extend
// them. The validator reads the user's DB copy, not this file.

import type { FillerCategory, GlueLevel } from "@/lib/types";

export interface GlueWordDef {
  word: string;
  category: FillerCategory;
  lemma?: string;
}

function words(category: FillerCategory, list: string[], lemma?: string): GlueWordDef[] {
  return list.map((word) => ({ word, category, lemma }));
}

const ABSOLUTE_BEGINNER: GlueWordDef[] = [
  ...words("article", ["el", "la", "los", "las", "un", "una", "unos", "unas"]),
  ...words("pronoun", ["yo", "tú", "él", "ella", "usted", "me", "te", "se", "mi", "tu", "su", "esto", "esta", "este", "eso", "esa", "ese"]),
  ...words("conjunction", ["y", "o", "pero", "que"]),
  ...words("preposition", ["de", "en", "a", "con", "para", "por"]),
  ...words("question_word", ["qué", "cómo", "cuándo", "dónde", "quién", "cuánto", "cuánta", "cuántos", "cuántas", "cuál", "por qué"]),
  ...words("verb_form", ["es", "soy", "eres", "son"], "ser"),
  ...words("verb_form", ["está", "estoy", "estás", "están"], "estar"),
  ...words("verb_form", ["hay"], "haber"),
  ...words("verb_form", ["tengo", "tienes", "tiene"], "tener"),
  // Structural adverbs only — content words like "hoy"/"aquí" belong in the
  // learner's own vocabulary, not the always-allowed glue. "bien" stays for
  // the tutor's "muy bien" encouragement.
  ...words("adverb", ["sí", "no", "muy", "bien", "más", "también"]),
  ...words("filler", ["hola", "adiós", "gracias", "por favor", "vale", "bueno", "pues", "perdón", "a ver", "claro", "un poco", "de acuerdo"]),
  // Survival phrases — every learner needs an escape hatch from turn one.
  ...words("filler", ["no sé", "no entiendo", "otra vez", "más despacio", "no lo sé"]),
];

const A1: GlueWordDef[] = [
  ...words("pronoun", ["nosotros", "nosotras", "vosotros", "vosotras", "ellos", "ellas", "ustedes", "nos", "os", "le", "lo", "les", "nuestro", "nuestra", "vuestro", "vuestra", "estos", "estas", "esos", "esas", "algo", "nada", "alguien", "nadie", "todo", "toda", "todos", "todas", "otro", "otra", "otros", "otras"]),
  ...words("conjunction", ["porque", "cuando", "si", "como"]),
  ...words("preposition", ["sin", "sobre", "entre", "desde", "hasta"]),
  ...words("verb_form", ["somos", "sois"], "ser"),
  ...words("verb_form", ["estamos", "estáis"], "estar"),
  ...words("verb_form", ["tenemos", "tenéis", "tienen"], "tener"),
  ...words("verb_form", ["voy", "vas", "va", "vamos", "vais", "van"], "ir"),
  ...words("verb_form", ["hago", "haces", "hace", "hacemos", "hacéis", "hacen"], "hacer"),
  ...words("adverb", ["mal", "menos", "mucho", "mucha", "muchos", "muchas", "poco", "poca", "pocos", "pocas", "siempre", "nunca", "hoy", "mañana", "ayer", "ahora", "aquí", "allí", "ahí", "así", "luego", "antes", "después", "tarde", "temprano", "solo", "casi"]),
  ...words("filler", ["oye", "mira", "venga", "genial", "estupendo", "lo siento", "de nada", "hasta luego", "muy bien"]),
];

const A2: GlueWordDef[] = [
  ...words("conjunction", ["aunque", "mientras", "entonces", "pues"]),
  ...words("preposition", ["durante", "según", "contra", "hacia"]),
  ...words("verb_form", ["fui", "fuiste", "fue", "fuimos", "fuisteis", "fueron", "era", "eras", "éramos", "erais", "eran"], "ser"),
  ...words("verb_form", ["estuve", "estuviste", "estuvo", "estuvimos", "estuvieron", "estaba", "estabas", "estaban"], "estar"),
  ...words("verb_form", ["tuve", "tuviste", "tuvo", "tuvimos", "tuvieron", "tenía", "tenías", "tenían"], "tener"),
  ...words("verb_form", ["iba", "ibas", "íbamos", "iban"], "ir"),
  ...words("verb_form", ["hice", "hiciste", "hizo", "hicimos", "hicieron", "hacía", "hacías", "hacían"], "hacer"),
  ...words("verb_form", ["había", "ha", "has", "he", "hemos", "habéis", "han"], "haber"),
  ...words("adverb", ["ya", "todavía", "aún", "quizás", "quizá", "bastante", "demasiado", "pronto", "despacio", "juntos", "juntas"]),
  ...words("filler", ["por supuesto", "en serio", "qué bien", "no pasa nada", "es verdad", "tienes razón", "me parece bien"]),
];

const B1: GlueWordDef[] = [
  ...words("conjunction", ["sin embargo", "además", "por eso", "así que", "en cambio", "o sea", "es decir", "a pesar de", "en cuanto"]),
  ...words("verb_form", ["sea", "seas", "sean", "sería", "serías", "serían", "fuera"], "ser"),
  ...words("verb_form", ["esté", "estés", "estén", "estaría", "estarían"], "estar"),
  ...words("verb_form", ["tenga", "tengas", "tengan", "tendría", "tendrían", "tendré", "tendrás"], "tener"),
  ...words("verb_form", ["vaya", "vayas", "vayan", "iría", "irían", "iré", "irás", "irá"], "ir"),
  ...words("verb_form", ["haga", "hagas", "hagan", "haría", "harían", "haré", "harás", "hará"], "hacer"),
  ...words("verb_form", ["haya", "habría", "habrá", "hubiera"], "haber"),
  ...words("adverb", ["realmente", "probablemente", "seguramente", "apenas", "incluso", "tal vez", "a lo mejor", "mientras tanto"]),
  ...words("filler", ["la verdad es que", "lo que pasa es que", "depende", "ojalá", "menos mal", "qué va", "vamos a ver"]),
];

const LEVEL_ORDER: GlueLevel[] = ["absolute_beginner", "a1", "a2", "b1"];

const LEVEL_SETS: Record<GlueLevel, GlueWordDef[]> = {
  absolute_beginner: ABSOLUTE_BEGINNER,
  a1: A1,
  a2: A2,
  b1: B1,
};

/** All glue words for a level, including every lower level (cumulative). */
export function glueWordsForLevel(level: GlueLevel): GlueWordDef[] {
  const idx = LEVEL_ORDER.indexOf(level);
  const result: GlueWordDef[] = [];
  const seen = new Set<string>();
  for (let i = 0; i <= idx; i++) {
    for (const def of LEVEL_SETS[LEVEL_ORDER[i]]) {
      if (!seen.has(def.word)) {
        seen.add(def.word);
        result.push(def);
      }
    }
  }
  return result;
}

export const GLUE_LEVELS = LEVEL_ORDER;

export const GLUE_LEVEL_LABELS: Record<GlueLevel, string> = {
  absolute_beginner: "Absolute beginner",
  a1: "A1",
  a2: "A2",
  b1: "B1",
};
