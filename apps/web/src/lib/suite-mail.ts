// Walkthru's invite emails go out through Survey's one mail sender (the
// `send-email` edge function on the shared Supabase project). Survey holds
// the suite's only verified sender, so Walkthru needs no mail key of its own.
// The call runs as the signed-in person: Survey checks that the address has a
// live Walkthru invite that person manages, caps how many go out an hour, and
// keeps the button on a Walkthru address.

export type SuiteMailTemplate = "walkthru-invite" | "walkthru-company-invite";

export type SuiteMailResult = { sent: true } | { sent: false; reason: string };

type FunctionsClient = {
  functions: {
    invoke: (
      name: string,
      options: { body: Record<string, unknown> },
    ) => Promise<{ data: unknown; error: unknown }>;
  };
};

export async function sendSuiteMail(
  supabase: FunctionsClient,
  input: {
    to: string;
    subject: string;
    template: SuiteMailTemplate;
    data: Record<string, unknown>;
  },
): Promise<SuiteMailResult> {
  try {
    const { error } = await supabase.functions.invoke("send-email", {
      body: {
        to: input.to,
        subject: input.subject,
        template: input.template,
        data: input.data,
      },
    });
    if (!error) return { sent: true };
    const status = errorStatus(error);
    console.warn("[suite-mail] send-email refused", {
      template: input.template,
      status,
    });
    if (status === 429) {
      return { sent: false, reason: "Too many emails this hour. Try again later." };
    }
    return { sent: false, reason: "The email couldn't be sent." };
  } catch (err) {
    console.warn("[suite-mail] send-email failed", {
      template: input.template,
      message: err instanceof Error ? err.message : String(err),
    });
    return { sent: false, reason: "The email couldn't be sent." };
  }
}

function errorStatus(error: unknown): number | null {
  const context = (error as { context?: unknown } | null)?.context;
  const status = (context as { status?: unknown } | null)?.status;
  return typeof status === "number" ? status : null;
}
