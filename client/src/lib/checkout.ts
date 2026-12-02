import { inr } from "./format";
import type { GatewayCode } from "./types";

interface RazorpayResponse {
  razorpay_payment_id: string;
  razorpay_signature: string;
}
interface RazorpayInstance {
  on: (
    event: "payment.failed",
    cb: (r: { error?: { description?: string } }) => void,
  ) => void;
  open: () => void;
}
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

export interface CheckoutOrder {
  provider: GatewayCode;
  orderId: string;
  amount: number;
  currency: string;
  name?: string;
  description?: string;
  keyId?: string;
  prefill?: Record<string, string | undefined>;
  redirect?: RedirectForm | null;
}
interface RedirectForm {
  url: string;
  fields: Record<string, string>;
}

function loadRazorpay(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve();
    s.onerror = () =>
      reject(
        new Error(
          "Could not load the payment gateway. Check your internet connection.",
        ),
      );
    document.body.appendChild(s);
  });
}

/** PayU / CCAvenue: the browser posts a signed form to the gateway's hosted page. */
function submitRedirect({ url, fields }: RedirectForm) {
  const f = document.createElement("form");
  f.method = "POST";
  f.action = url;
  for (const [k, v] of Object.entries(fields)) {
    const i = document.createElement("input");
    i.type = "hidden";
    i.name = k;
    i.value = v ?? "";
    f.appendChild(i);
  }
  document.body.appendChild(f);
  f.submit();
}

/** Opens the gateway for an order; `verify` is called with the gateway's response once paid. */
export async function runCheckout(
  o: CheckoutOrder,
  verify: (body: {
    paymentId?: string;
    signature?: string;
  }) => Promise<unknown>,
): Promise<void> {
  if (o.redirect) return submitRedirect(o.redirect);
  if (o.provider === "demo") {
    if (
      window.confirm(
        `Demo payment gateway (no Razorpay keys configured).\n\nPay ${inr(o.amount / 100)} for ${o.description}?`,
      )
    )
      await verify({});
    return;
  }
  await loadRazorpay();
  const Razorpay = window.Razorpay;
  if (!Razorpay) throw new Error("Could not load the payment gateway.");
  await new Promise<void>((resolve, reject) => {
    const rzp = new Razorpay({
      key: o.keyId,
      order_id: o.orderId,
      amount: o.amount,
      currency: o.currency,
      name: o.name,
      description: o.description,
      prefill: o.prefill,
      theme: { color: "#1d4ed8" },
      handler: (r: RazorpayResponse) =>
        Promise.resolve(
          verify({
            paymentId: r.razorpay_payment_id,
            signature: r.razorpay_signature,
          }),
        ).then(() => resolve(), reject),
      modal: { ondismiss: () => resolve() },
    });
    rzp.on("payment.failed", (r) =>
      reject(new Error(r.error?.description || "Payment failed")),
    );
    rzp.open();
  });
}
