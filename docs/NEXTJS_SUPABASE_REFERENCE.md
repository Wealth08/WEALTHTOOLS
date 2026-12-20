# Next.js App Router API Route Reference (`app/api/wallet/fund/route.ts`)

Use this reference route in a standalone Next.js + Supabase deployment to dispatch immediate email alerts to `fubarawealth06@gmail.com` whenever a user submits a Kuda Bank wallet funding request.

```ts
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const ADMIN_NOTIFICATION_EMAIL = 'fubarawealth06@gmail.com';

export async function POST(req: NextRequest) {
  try {
    const { amount, senderReference } = await req.json();
    const numericAmount = Number(amount);

    if (!numericAmount || numericAmount <= 0) {
      return NextResponse.json({ error: 'Valid transfer amount is required' }, { status: 400 });
    }

    const authHeader = req.headers.get('authorization');
    if (!authHeader) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user) {
      return NextResponse.json({ error: 'Invalid session' }, { status: 401 });
    }

    const { data: fundingRequest, error: insertError } = await supabase
      .from('wallet_funding_requests')
      .insert({
        user_id: user.id,
        amount: numericAmount,
        bank_name: 'Kuda Bank',
        account_number: '2040850986',
        sender_reference: senderReference || null,
        status: 'pending',
      })
      .select()
      .single();

    if (insertError) {
      return NextResponse.json({ error: insertError.message }, { status: 500 });
    }

    if (process.env.RESEND_API_KEY) {
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: 'Wealthtools Alerts <alerts@wealthtools.io>',
          to: [ADMIN_NOTIFICATION_EMAIL],
          subject: `New Wallet Funding Request: NGN ${numericAmount.toLocaleString()}`,
          html: `
            <div style="font-family: sans-serif; color: #0a0a0a; max-width: 520px; padding: 24px; border: 1px solid #e5e5e5;">
              <h2 style="margin: 0 0 12px;">Wallet Funding Pending Verification</h2>
              <p>A user has reported a manual Kuda Bank transfer and is awaiting approval.</p>
              <hr style="border: none; border-top: 1px solid #e5e5e5; margin: 16px 0;" />
              <p><strong>User Email:</strong> ${user.email}</p>
              <p><strong>Amount:</strong> NGN ${numericAmount.toLocaleString()}</p>
              <p><strong>Bank:</strong> Kuda Bank (2040850986)</p>
              <p><strong>Reference:</strong> ${senderReference || 'Not provided'}</p>
              <p><strong>Request ID:</strong> ${fundingRequest.id}</p>
            </div>
          `,
        }),
      });
    }

    return NextResponse.json({
      success: true,
      request: fundingRequest,
      notifiedEmail: ADMIN_NOTIFICATION_EMAIL,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
```
