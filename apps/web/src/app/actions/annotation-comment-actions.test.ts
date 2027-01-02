import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCurrentUser } from "@/lib/auth";
import { sendCommentMentionEmail } from "@/lib/email-server";
import { createClient } from "@/utils/supabase/server";
import { notifyCommentMentionsAction } from "./annotation-comment-actions";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/utils/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/email-server", () => ({ sendCommentMentionEmail: vi.fn() }));

const W = "00000000-0000-4000-8000-000000000001";
const C = "00000000-0000-4000-8000-000000000002";
const rpc = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getCurrentUser).mockResolvedValue({ id: "u" } as never);
  vi.mocked(createClient).mockResolvedValue({ rpc } as never);
  vi.mocked(sendCommentMentionEmail).mockResolvedValue({ ok: true, sent: true });
});

describe("notifyCommentMentionsAction", () => {
  it("emails each person the database hands back, with a link to the comment", async () => {
    rpc.mockResolvedValue({
      data: [{ email: "guest@example.com", author_name: "Olive", walkthrough_name: "Collier", body: "See @Guest" }],
      error: null,
    });
    expect(await notifyCommentMentionsAction({ walkthroughId: W, commentId: C })).toEqual({ sent: 1 });
    expect(rpc).toHaveBeenCalledWith("claim_annotation_comment_mentions", { p_comment_id: C });
    expect(sendCommentMentionEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: "guest@example.com", authorName: "Olive", link: expect.stringContaining(`/walkthroughs/${W}?comment=${C}`), settingsLink: expect.stringMatching(/\/\?section=settings&tab=notifications$/) }),
    );
  });

  it("sends nothing for a guest or bad ids", async () => {
    expect(await notifyCommentMentionsAction({ walkthroughId: "x", commentId: C })).toEqual({ sent: 0 });
    vi.mocked(getCurrentUser).mockResolvedValue(null as never);
    expect(await notifyCommentMentionsAction({ walkthroughId: W, commentId: C })).toEqual({ sent: 0 });
    expect(rpc).not.toHaveBeenCalled();
  });
});
