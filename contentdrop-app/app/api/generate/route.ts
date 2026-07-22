// app/api/generate/route.ts
// Generates video ideas via Claude API, respecting free/pro limits

import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';

const FREE_DAILY_LIMIT = 3;

export async function POST(req: NextRequest) {
  try {
    const { userId, niche } = await req.json();
    if (!userId || !niche) {
      return NextResponse.json({ error: 'Missing userId or niche' }, { status: 400 });
    }

    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('plan, free_ideas_used_today, free_ideas_reset_at')
      .eq('id', userId)
      .single();

    if (!profile) {
      return NextResponse.json({ error: 'Profile not found' }, { status: 404 });
    }

    // Reset daily limit if a new day has started
    const today = new Date().toISOString().split('T')[0];
    let usedToday = profile.free_ideas_used_today;
    if (profile.free_ideas_reset_at !== today) {
      usedToday = 0;
      await supabaseAdmin
        .from('profiles')
        .update({ free_ideas_used_today: 0, free_ideas_reset_at: today })
        .eq('id', userId);
    }

    if (profile.plan === 'free' && usedToday >= FREE_DAILY_LIMIT) {
      return NextResponse.json({ error: 'free_limit_reached' }, { status: 403 });
    }

    // Request to Claude API
    const aiResponse = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY!,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-6',
        max_tokens: 500,
        messages: [
          {
            role: 'user',
            content: `You are a short-form video content strategist. Generate 5 specific, actionable video ideas for a content creator in the niche: "${niche}". For each idea, give a hook (first line) and format (e.g. tutorial, story time, before/after). Respond ONLY as a JSON array of objects with "hook" and "format" fields, no other text.`,
          },
        ],
      }),
    });

    const aiData = await aiResponse.json();
    const text = aiData.content?.[0]?.text ?? '[]';
    const ideas = JSON.parse(text.replace(/```json|```/g, '').trim());

    // Save ideas to the database
    const rows = ideas.map((idea: any) => ({
      user_id: userId,
      niche,
      idea_text: `${idea.hook} (${idea.format})`,
    }));
    await supabaseAdmin.from('ideas').insert(rows);

    if (profile.plan === 'free') {
      await supabaseAdmin
        .from('profiles')
        .update({ free_ideas_used_today: usedToday + 1 })
        .eq('id', userId);
    }

    return NextResponse.json({ ideas });
  } catch (err: any) {
    console.error('Generate error:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

