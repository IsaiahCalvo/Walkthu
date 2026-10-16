  // Original Walkthu scheduler API; no estimator equations are replaced.
  enum class InputStatus { Accepted, Duplicate, Invalid, Closed };
  enum class PumpStatus { WaitingImu, WaitingOutput, Emitted, Duplicate, Invalid, Closed };
  InputStatus ingestIncrementalImu(const ImuData<double>::Ptr& source);
  PumpStatus pumpOneTarget(const OpticalFlowResult::Ptr& source);
  bool finishIncremental();
