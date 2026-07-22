// app/api/webhook/route.ts
// Handles Stripe events: subscription activation/cancellation
// In the Stripe Dashboard, set the endpoint to: https://your-domain.com/api/webhook

import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import { supabaseAdmin } from '@/lib/supabase';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: '2026-06-24.dahlia',
});

export async function POST(req: NextRequest) {
  const body = await req.text();
  const signature = req.headers.get('stripe-signature')!;

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, signature, process.env.STRIPE_WEBHOOK_SECRET!);
  } catch (err: any) {
    console.error('Webhook signature verification failed:', err.message);
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
  }

  switch (event.type) {
    case 'customer.subscription.created':
    case 'customer.subscription.updated': {
      const subscription = event.data.object as Stripe.Subscription;
      const userId = subscription.metadata.userId;
      await supabaseAdmin
        .from('profiles')
        .update({
          plan: subscription.status === 'active' ? 'pro' : 'free',
          subscription_status: subscription.status,
          stripe_subscription_id: subscription.id,
        })
        .eq('id', userId);
      break;
    }

    case 'customer.subscription.deleted': {
      const subscription = event.data.object as Stripe.Subscription;
      const userId = subscription.metadata.userId;
      await supabaseAdmin
        .from('profiles')
        .update({ plan: 'free', subscription_status: 'cancelled' })
        .eq('id', userId);
      break;
    }
  }

  return NextResponse.json({ received: true });
}
