# Integrated application verification, retained v5 failure

The unchanged Node22 full `npm run verify:lint` run at source
`eb7f93d5d9cc854910b8cdd4b39ceea967b40742` exited1 after1501.606141s
(1499.583899s command execution; original3600s execution limit).
Lint and572shared tests passed. Web completed299files:2173passed/6failed.
Five tests timed out: archive180k-event case45s, developer page links5s,
imported Square edit bake5s, home paging5s and template rename5s.
The sixth was the deferred viewer preview handoff's default RTL waitFor expiry;
its mounted canvas does not itself establish that the presentation rAF ran.

All source trees remained unchanged and owned cleanup completed with zero
remaining descendants. Exact raw command output is retained in
`native-integrated-gate-v5.log`, SHA256
`086064feb2aaf795727b4e12a401dfdd6c8e90128adda28c788932c8ebba4612`.
The `failure:null` field means no supervisor exception; `passed:false` and
`exit_code:1` preserve the actual npm failure. Concurrent workloads are recorded
in `native-integrated-gate-v5-resource-context.json`; no sole cause is asserted.
Mobile, types, build and bundle audits did not execute in that full command.

Separate explicit remaining-stage receipts are not a full-gate pass:

- `post-web-mobile-v1`:382tests/32files pass,116.569603s whole,
  source9c10244. No physical-device qualification.
- `post-web-bundle-audit-v1`:pass5.495511s whole, source4644375.
- `post-web-types-v1`: all shared/web/mobile typechecks pass,323.270665s whole,
  source9c10244.
- `post-web-build-v1`: production shared/web build pass,474.497689s whole.
- `post-web-client-audit-v1`: client bundle audit pass,4.116848s whole.
  Both cover the later deterministic fixture tree037b89a2, before new native
  source integration. They do not establish a full command pass.

The app and package source trees in these receipts are identical to the full
v5 snapshot. Experimental source-only commits do not change those inputs.
Separate focused test diagnosis retains original limits and assertions. A later
whole application gate must be recorded separately after integration; these
stage results do not erase or supersede the six failures above.
