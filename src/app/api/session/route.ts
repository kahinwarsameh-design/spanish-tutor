import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/supabase/server";
import { checkRateLimit, handleApiError } from "@/lib/api";
import { startSessionSchema } from "@/lib/schemas";
import {
  generateValidatedResponse,
  loadContext,
  logPracticeEvents,
  saveTurn,
  stepInstruction,
} from "@/lib/services/conversationService";
import { generateLessonPlan } from "@/lib/services/lessonPlanService";
import { listEntries } from "@/lib/services/vocabService";

// Start a conversation session and return the tutor's validated greeting.
// Lesson and review sessions get a generated plan the tutor must follow.
export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await requireUser();
    checkRateLimit(user.id, "session-start", 10);
    const input = startSessionSchema.parse(await request.json());

    const usesPlan = input.mode === "lesson" || input.mode === "review";
    const plan = usesPlan
      ? generateLessonPlan(await listEntries(supabase, user.id), input.length)
      : null;
    if (usesPlan && (!plan || plan.steps.length === 0)) {
      return NextResponse.json(
        { error: "Add some vocabulary first — the lesson plan needs words to work with." },
        { status: 400 }
      );
    }

    const { data: session, error } = await supabase
      .from("sessions")
      .insert({
        user_id: user.id,
        mode: input.mode,
        scenario: input.scenario ?? null,
        strictness: input.strictness,
        topic: input.topic ?? null,
        plan,
        plan_step: 0,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);

    const ctx = await loadContext(supabase, user.id, session.id);
    const step = stepInstruction(ctx);
    const startMessage = step
      ? `(The session is starting. Greet the learner briefly in Spanish, then immediately do the lesson step below.)\n${step.text}`
      : "(The session is starting. Greet the learner briefly in Spanish and ask an easy opening question. If a scenario is set, open the role-play.)";

    const outcome = await generateValidatedResponse(supabase, ctx, startMessage);

    await saveTurn(supabase, { userId: user.id, sessionId: session.id }, {
      index: 0,
      role: "tutor",
      spanish: outcome.response.spanish,
      english: outcome.response.translation,
      validation: { ...outcome.validation, usedFallback: outcome.usedFallback },
    });
    await logPracticeEvents(supabase, ctx, outcome.response.spanish, "heard");

    // The greeting consumed step 0.
    if (plan) {
      await supabase.from("sessions").update({ plan_step: 1 }).eq("id", session.id);
    }

    return NextResponse.json({
      sessionId: session.id,
      tutor: outcome.response,
      validation: outcome.validation,
      usedFallback: outcome.usedFallback,
      totalSteps: plan?.steps.length ?? null,
      currentStep: plan ? 1 : null,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
