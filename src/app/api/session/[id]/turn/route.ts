import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { checkRateLimit, handleApiError } from "@/lib/api";
import {
  generateValidatedResponse,
  loadContext,
  logPracticeEvents,
  nextTurnIndex,
  saveTurn,
  stepInstruction,
} from "@/lib/services/conversationService";
import { checkGrammar } from "@/lib/services/grammarService";
import { tokenize } from "@/lib/services/normalization";

const bodySchema = z.object({
  userText: z.string().trim().min(1).max(2000),
  /** Client hint: the learner pressed "I don't know this word" / "Explain". */
  requestExplanation: z.boolean().optional(),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase, user } = await requireUser();
    checkRateLimit(user.id, "turn", 30);
    const { id: sessionId } = await params;
    const body = bodySchema.parse(await request.json());

    const ctx = await loadContext(supabase, user.id, sessionId);
    if (ctx.session.status !== "active") {
      return NextResponse.json({ error: "Session has ended" }, { status: 400 });
    }

    const userIndex = await nextTurnIndex(supabase, sessionId);
    await saveTurn(supabase, { userId: user.id, sessionId }, {
      index: userIndex,
      role: "user",
      spanish: body.userText,
      english: null,
    });

    // The learner's own words become echo-safe for the tutor immediately.
    for (const tok of tokenize(body.userText)) {
      ctx.kb.sessionEchoWords.add(tok.normalized);
      ctx.sessionWords.add(tok.normalized);
    }
    ctx.turns.push({ role: "user", spanish_text: body.userText, english_text: null, turn_index: userIndex });

    // Lesson step (or wrap-up) for plan sessions; null for free modes.
    const step = ctx.session.plan ? stepInstruction(ctx) : null;

    const extraInstruction = body.requestExplanation
      ? "(The learner pressed the explain button about your LAST message. Respond with type=\"explain\": explain your last Spanish sentence briefly in English, then give the same idea in a simpler approved-vocabulary Spanish sentence.)"
      : step?.text;

    // Grammar check runs in parallel with generation — independent of the
    // conversation model so mistakes are always captured.
    const [corrections, outcome] = await Promise.all([
      checkGrammar(body.userText),
      generateValidatedResponse(supabase, ctx, body.userText, extraInstruction),
    ]);

    const isExplanation = outcome.response.type === "explain";

    // Advance the plan pointer — but explanations don't consume a step.
    let sessionComplete = false;
    if (ctx.session.plan && !body.requestExplanation && !isExplanation) {
      if (step?.isWrapup) {
        sessionComplete = true;
      } else {
        await supabase
          .from("sessions")
          .update({ plan_step: ctx.session.plan_step + 1 })
          .eq("id", sessionId);
      }
    }

    await saveTurn(supabase, { userId: user.id, sessionId }, {
      index: userIndex + 1,
      role: "tutor",
      spanish: outcome.response.spanish,
      english: isExplanation ? outcome.response.english : outcome.response.translation,
      isExplanation,
      validation: {
        ...outcome.validation,
        usedFallback: outcome.usedFallback,
        correction: outcome.response.correction,
        corrections,
      },
    });

    // Practice events: tutor speech → heard; learner words → used correctly
    // unless the grammar checker flagged them; explanations logged per word.
    await logPracticeEvents(supabase, ctx, outcome.response.spanish, "heard", {
      explainedWord: outcome.response.explainedWord,
    });
    await logPracticeEvents(supabase, ctx, body.userText, "used_correctly");
    for (const c of corrections) {
      await logPracticeEvents(supabase, ctx, c.original, "used_incorrectly");
    }

    return NextResponse.json({
      tutor: outcome.response,
      corrections,
      validation: outcome.validation,
      usedFallback: outcome.usedFallback,
      attempts: outcome.attempts,
      sessionComplete,
      currentStep: ctx.session.plan
        ? Math.min(ctx.session.plan_step + 1, ctx.session.plan.steps.length)
        : null,
      totalSteps: ctx.session.plan?.steps.length ?? null,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
