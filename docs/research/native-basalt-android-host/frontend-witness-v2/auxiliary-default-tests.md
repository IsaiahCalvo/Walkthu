# Default mobile auxiliary regressions

The default mobile command uses apps/mobile/vitest.config.ts with src/**/*.test.ts only. The seven new auxiliary lifecycle cases previously lived in the module .test.tsx file and were therefore excluded. They now live directly in apps/mobile/src/features/capture/native-basalt-witness-auxiliary.test.ts, with its own jsdom directive; no wrapper imports historical test registration.

A shared test-only fixture holds the unchanged authored runtime/capture mocks and explicit beforeEach/afterEach setup. Importing it registers zero cases. The original module suite retains exactly seven historical controls and is still separately targeted. The focused auxiliary config points to the new default file, avoiding duplicate registration. All seven moved case bodies are byte-identical after reversing the one equivalent StrictMode JSX-to-React.createElement spelling; the accompanying JSON records the exact names and digest.

Source-only change: no production/session/controller/model/test limits changed, and no Node/test/type/compiler execution or broad input freeze occurred during the exclusive Android guest lease. Future combined verification must execute these cases and qualify the fixture import/hoisting against the actual runner.
