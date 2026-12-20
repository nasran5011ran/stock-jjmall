import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { recordBankPayment } from '@/lib/payment-listener';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Universal Bank & Payment Gateway Webhook Receiver
 * Compatible with GB Prime Pay, Omise, SCB, KBank, and Bank Notification Webhooks
 */
export async function POST(req: NextRequest) {
  try {
    const expectedSecret = process.env.WEBHOOK_SECRET;
    if (expectedSecret) {
      const provided = req.headers.get('x-webhook-secret') || '';
      const expectedBuf = Buffer.from(expectedSecret, 'utf8');
      const providedBuf = Buffer.from(provided, 'utf8');
      if (
        expectedBuf.length !== providedBuf.length ||
        !crypto.timingSafeEqual(expectedBuf, providedBuf)
      ) {
        return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
      }
    }

    const rawBody = await req.text();
    let body: Record<string, any> = Object.create(null);
    try {
      const parsed = JSON.parse(rawBody);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        body = parsed;
      }
    } catch {
      // Parse form-urlencoded if sent as form (guard against prototype pollution)
      const params = new URLSearchParams(rawBody);
      params.forEach((value, key) => {
        if (!FORBIDDEN_KEYS.has(key)) {
          body[key] = value;
        }
      });
    }

    // Extract amount and reference from various gateway formats
    const amount =
      body.amount ??
      body.totalAmount ??
      body.value ??
      (body.charge ? body.charge.amount / 100 : 0);

    const txRef =
      body.referenceNo ??
      body.referenceId ??
      body.transactionId ??
      body.id ??
      body.orderId ??
      `TXN_${Date.now()}`;

    const storeId = body.storeId ?? body.merchantId ?? null;
    const bank = body.bank ?? body.paymentType ?? 'PROMPTPAY';

    if (amount && Number(amount) > 0) {
      recordBankPayment({
        txRef: String(txRef),
        storeId: storeId ? parseInt(String(storeId), 10) : null,
        amount: Number(amount),
        bank: String(bank),
      });

      console.log(`[Bank Webhook] Payment Received: ฿${Number(amount)} (Ref: ${String(txRef).slice(0, 64)})`);
    }

    return NextResponse.json({ success: true, message: 'Webhook received and processed' });
  } catch (error) {
    console.error('Webhook error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}
