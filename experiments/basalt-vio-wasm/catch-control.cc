// Original MIT. A catch may not turn an unsupported exception into success.
int main() {
#ifdef WALKTHU_THROW_CONTROL
  try { throw 42; } catch (...) { return 0; }
#endif
  return 0;
}
