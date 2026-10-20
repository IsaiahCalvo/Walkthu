# Connected Git publication from this cloud runtime

Use the connected GitHub app when shell Git/gh authorization is expired. Do not
ask the owner to supply credentials, switch machines, restart or change billing.
The private repository does not currently have qualified zero-cost hosted Actions;
keep `[skip ci]` in every new PR HEAD and run required checks locally in the cloud.

On 2026-10-20 authenticated shell fetch and non-force push succeeded again.
Probe current authorization without exposing credentials. When available, fetch
feature/indoor-foundation, verify its exact expected mapped parent, create a commit
with the intended local tree and that remote parent using git commit-tree, then
push without force. Independently verify PR HEAD before atomically advancing the
mapping. Local and published commit identities differ; trees must match. Preserve
the connected-API route below as fallback, not a claim that shell is still blocked.

## Exact-tree, expected-parent publication

The external state file `/workspace/scratch/indoor-git-connector-state.json` records
local_head, remote_head and their identical Git tree. On 2026-10-17 local
b8fc9a7dedd9f487f62b8964e0ecba7fa74d233c was published as remote
db6591c30cf833e737f7df1429a36bed826e6d32, tree
24da5c38216325cce57eabc0c95e41fb09117284. Commit identities differ because the
connected app creates its own commit author/timestamps; never claim equal SHAs.
That checkpoint is historical after subsequent publication; use the current state
file and independently inspect the PR head before every new branch update.

1. Inspect agents/worktrees and protect any running verifier's frozen checkout.
   Integrate disjoint reviewed changes into a separate local pending ref if needed.
2. Read the external state file. Verify that local_head still has recorded tree
   and is an ancestor of the intended new local commit. Inspect the remote PR head;
   a changed remote requires reconciliation, never force.
3. Generate the complete diff from recorded local_head to intended local head.
   Preserve modes and deletion semantics. Exclude raw/customer/private traces and
   binaries. For existing UTF-8 documents/code, create_tree with base_tree_sha equal
   to recorded tree and exact changed file contents; use blobs for binary content
   only if explicitly appropriate to this task. Do not normalize file bytes.
4. Assert the returned Git tree SHA equals the intended local commit's tree SHA.
   Any mismatch stops publication. Create a `[skip ci]` commit with parent_sha equal
   to recorded remote_head and that exact tree. Use update_ref with expected_sha
   equal to recorded remote_head and force=false. Do not merge production.
5. Confirm success/new PR head, then atomically update the external state mapping
   to intended local_head/new remote_head/exact tree. Persist review evidence and
   useful next steps in Linear/continuation. Attach the existing PR only if it is
   not already attached; do not create another PR for the same branch by default.

Do not shell-interpolate source or messages: use structured tool arguments. For
large payloads write pure ASCII JSON with ensure_ascii escaping, inspect size and
load bounded chunks via exec; verify every chunk length before JSON.parse. Never
print content/base64/raw source traces to chat. Tool metadata and resulting SHAs
are enough. Local main history remains valid; no reset/force/reconstruction needed.

If the Git connected app also becomes unavailable, keep reviewable local commits
and record that genuine publication blocker; continue disjoint authorized work.
Never pretend a local commit was pushed or that an in-flight test passed.
